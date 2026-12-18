// Series 3 «Почему лопаются трубы» — the film's clock (docs/ideas/razrez.md «Серия 3 — план»; the templates docs/templates.md).
// The hero: a copper pipe close (a macro, shallow focus). The physics: water freezing grows ~9 %; an ice plug where the pipe is cold (at the
// crawlspace's vent) and a shut tap trap the water between them; the ice pushes on it and the pressure climbs 3 → ~275 atm; the pipe
// bursts where there is NO ice — in the warm part, by the gauge, under the sink. The fix: a dripping tap (the pressure has a way out),
// the pipe insulated and the vent shut, or the system drained.
//   0–1,6   hook — macro: the warm copper riser bulges and splits, a spurt, then the water runs out; a question at the top;
//   1,6–4,2 cut: the dacha at night in the snow, −20 °C, one warm window (the heating on low); 2,9 cut: its plinth, the camera pushes in to
//           the open vent;
//   4,2–6,8 cut, x-ray: the crawlspace at the open vent — the cold air on the pipe, frost, the ice plug grows; a fast clock (hours pass);
//   6,8–9,0 cut: the gauge in the room — the needle climbs 30 → 275 atm (ticks, the metal groans); TRAPPED WATER;
//   9,0–11,2 down the riser to the warm part (no x-ray): it bulges and bursts; BURST HERE — NO ICE; the pressure gone;
//   11,2–16,2 cut, the fix: the whole cut, the tap opened a crack — it drips; the camera to the vent: the vent shut first, then the insulation
//            snapped on — the crawlspace warms, the plug thaws; 16,2 cut: the macro as at the start, a question — the loop (last frame = first).
// The realist 2026-12-18: the ice grows as long as the needle climbs (the plug lengthens ~0,4 m toward the tap: only new ice raises the
// pressure); the ice never fatter than the pipe; the pressure climbs nearly linearly while the copper is elastic, then a shelf as it yields
// and bulges; a clock on screen — it takes hours.
export const DUR = 18;

const cl = (x) => Math.max(0, Math.min(1, x));
const ease = (x) => { x = cl(x); return x * x * (3 - 2 * x); };
const seg = (t, a, b) => ease((t - a) / (b - a));

// the exterior set stands far from the section (its lights and fog don't reach it)
export const EXT = [200, 0, 0];
const E = (x, y, z) => [EXT[0] + x, EXT[1] + y, EXT[2] + z];
// the camera's places (m); focus — the distance in focus (default: to `at`), blur — the lens's opening (0 — all sharp)
export const SHOTS = {
  macro: { pos: [0.6, 0.335, 0.13], at: [0.452, 0.3, 0.03], fov: 30, blur: 1 },
  ext: { pos: E(-9.5, 2.6, 15.5), at: E(-0.6, 1.6, 0), fov: 38, blur: 0 },
  ext2: { pos: E(-9.2, 2.45, 15.0), at: E(-0.7, 1.5, 0.2), fov: 37, blur: 0 },
  // (the plinth's vent, pushed in on — the vent set by the scene at PLINTH_VENT: ≥ 30 % of the way, ≥ 4 % of the frame at the end)
  plinth: { pos: E(-5.3, 1.4, 7.6), at: E(-3.05, 0.62, 1.6), fov: 35, blur: 0, push: true },
  plinth2: { pos: E(-4.6, 1.05, 5.8), at: E(-3.05, 0.62, 1.6), fov: 35, blur: 0 },
  vent: { pos: [0.0, -0.32, 0.85], at: [-0.24, -0.5, 0.0], fov: 40, blur: 0.5 },
  gauge: { pos: [0.53, 0.65, 0.44], at: [0.452, 0.6, 0.12], fov: 30, blur: 0.8 },
  burst: { pos: [0.64, 0.36, 0.2], at: [0.452, 0.3, 0.035], fov: 32, blur: 0.8 },
  wide: { pos: [0.0, -0.12, 2.6], at: [-0.04, 0.12, 0], fov: 46, blur: 0.15 },
};
export const CUTS = [1.6, 2.9, 4.2, 6.8, 11.2, 16.2];
const CAM = [[0, 'macro'], [1.6, 'macro'], [1.6, 'ext'], [2.9, 'ext2'], [2.9, 'plinth'], [4.2, 'plinth2'], [4.2, 'vent'], [6.8, 'vent'], [6.8, 'gauge'], [9.0, 'gauge'], [9.8, 'burst'], [11.2, 'burst'],
  [11.2, 'wide'], [12.8, 'wide'], [15.2, 'vent'], [16.2, 'vent'], [16.2, 'macro'], [DUR, 'macro']];
export function cameraAt(t) {
  for (let i = 1; i < CAM.length; i++) if ((t < CAM[i][0] && CAM[i][0] > CAM[i - 1][0]) || i === CAM.length - 1) {
    const [ta, a] = CAM[i - 1], [tb, b] = CAM[i], k = cl((t - ta) / (tb - ta)), A = SHOTS[a], B = SHOTS[b];
    // (a hold creeps 2 % toward its subject — alive, not frozen; the hold that ends the film creeps back so its last frame is its first)
    if (a === b) { const d = a === 'macro' && ta > 0 ? 0.015 * (1 - k) : a === 'macro' ? 0.015 * k : 0.02 * k;
      return { pos: A.pos.map((v, j) => v + (A.at[j] - v) * d), at: A.at, fov: A.fov, blur: A.blur, focus: Math.hypot(...A.pos.map((v, j) => v - A.at[j])) * (1 - d) }; }
    const e = A.push ? (k < 0.25 ? k * k / 0.5 : k - 0.125) / 0.875 : ease(k), held = i >= 2 && CAM[i - 2][1] === a && CAM[i - 2][0] < ta, pa = A.pos.map((v, j) => v + (A.at[j] - v) * (held ? 0.02 : 0));
    const pos = pa.map((v, j) => v + (B.pos[j] - v) * e), at = A.at.map((v, j) => v + (B.at[j] - v) * e);
    return { pos, at, fov: A.fov * Math.pow(B.fov / A.fov, e), blur: A.blur + (B.blur - A.blur) * e, focus: Math.hypot(...pos.map((v, j) => v - at[j])) };
  }
}

// the pressure (atm) between the plug and the tap: the mains' 3 until the plug closes (5,7 s), then the new ice's push — nearly linear
// while the copper is elastic (3 → 245 by 9,2, a little slower as the ice grows slower); then a shelf, 245 → 275, as the copper yields and
// bulges; it splits at 10,1 — gone in 0,1 s. The fix: 3 all along
export function pressureAt(t) {
  if (t < 5.7) return 3;
  if (t < 9.2) return 3 + 242 * Math.pow((t - 5.7) / 3.5, 0.9);
  if (t < 10.1) return 245 + 30 * (1 - Math.pow(1 - (t - 9.2) / 0.9, 2));
  if (t < 11.2) return 275 * (1 - cl((t - 10.1) / 0.1));
  return 3;
}
// the plug's ends (x along the run, m): it closes 4,4–5,7 between −0,4 and −0,1 at the vent; then it lengthens toward the tap (the water it
// pushes on is there), slower as it leaves the cold — −0,1 → +0,25 by 10,1 — its vent end barely moving. In the fix it is the plug as it
// closed, until the vent is shut and the pipe wrapped: it thaws to its middle 15,4–16,0
export function plugAt(t) {
  if (t < 1.6) return [-0.4, -0.1];
  if (t < 4.2) return null;
  if (t < 11.2) { const k = cl((t - 5.7) / 4.4), g = 1 - Math.pow(1 - k, 1.6); return [-0.4 - 0.05 * g, -0.1 + 0.35 * g]; }
  const m = seg(t, 15.4, 16.0); return m >= 1 ? null : [-0.4 + 0.15 * m, -0.1 - 0.15 * m];
}
// the burst (one pipe, two times): 0 — whole; bulge 0…1 (the copper swells ~15 % before it gives); split 0…1 (the fish-mouth opens); jet —
// the seconds since it split (the spurt, then the riser's water running out)
function burstAt(t) {
  if (t < 1.6) return { bulge: seg(t, 0.1, 0.78), split: seg(t, 0.78, 0.98), jet: t >= 0.8 ? t - 0.8 : -1 };
  if (t >= 9.2 && t < 11.2) return { bulge: seg(t, 9.2, 10.1), split: seg(t, 10.1, 10.3), jet: t >= 10.12 ? t - 10.12 : -1 };
  return { bulge: 0, split: 0, jet: -1 };
}

export function stateAt(t) {
  t = cl(t / DUR) * DUR;
  const S = { day: 0, cam: cameraAt(t), shot: t >= 1.6 && t < 4.2 ? 'ext' : 'section' };
  S.plug = plugAt(t);
  S.burst = burstAt(t);
  S.p = pressureAt(t);
  // the x-ray (the copper see-through, the water and the ice inside seen): the crawlspace and the gauge; off before the burst; on in the fix's
  // wide shot and at the vent; never in the macro
  S.xray = t >= 4.2 && t < 9.6 ? cl((t - 4.3) / 0.4) * (1 - cl((t - 9.0) / 0.5)) : t >= 11.2 && t < 16.2 ? cl((t - 11.25) / 0.3) : 0;
  // the ice: from the pipe's wall in, at the vent (4,4–5,7 closes it — a plug); in the fix it is there till it thaws (S.plug)
  S.ice = t < 4.2 ? (t < 1.6 ? 1 : 0) : t < 11.2 ? cl((t - 4.4) / 1.3) : S.plug ? 1 : 0;
  S.frost = t < 4.2 ? 1 : t < 11.2 ? cl((t - 4.3) / 1.0) : 1;
  // the cold air through the vent (onto the pipe), till the vent is shut in the fix
  S.cold = t >= 4.2 && t < 6.8 ? cl((t - 4.3) / 0.4) : t >= 11.2 && t < 16.2 ? 1 - seg(t, 14.7, 15.1) : 0;
  // the fix: the tap a crack open (11,5) — a drop every 0,55 s; the vent's cover first (14,7–15,1), then the insulation snapped on (15,0–15,4)
  S.fix = t >= 11.2 && t < 16.2 ? 1 : 0;
  S.tapOpen = t >= 11.2 ? seg(t, 11.45, 11.75) : 0;
  S.drip = t >= 11.75 && t < 16.2 ? t - 11.75 : -1;
  S.insul = t >= 11.2 && t < 16.2 ? cl((t - 15.0) / 0.4) : 0;
  S.ventShut = t >= 11.2 && t < 16.2 ? seg(t, 14.7, 15.1) : 0;
  // the captions (pop in 0,15 s, out 0,25 s — gone before a cut); the questions at the top
  const pop = (a, b) => cl((t - a) / 0.15) * (1 - cl((t - b) / 0.25));
  S.labels = { ask: pop(-1, 1.4), temp: pop(1.75, 3.95), ice: pop(4.9, 6.55), trapped: pop(7.0, 8.45), burst: pop(10.2, 10.95), drip: pop(11.8, 12.75), insul: pop(15.0, 15.95), ask2: pop(16.25, DUR + 1) };
  // the gauge's readout (big, at the top right) with the fast clock under it — 1:40 AM at 4,4 → 4:50 AM at the split (10,1): the hours the
  // plug and the climb take (the realist); the psi at the top (the American viewers). Not in the fix (there the drip's caption says it)
  const ra = t >= 4.4 && t < 11.2 ? cl((t - 4.4) / 0.3) * (1 - cl((t - 10.7) / 0.3)) : 0;
  const mins = 100 + 190 * cl((t - 4.4) / 5.7), clock = `${Math.floor(mins / 60)}:${String(Math.floor(mins % 60)).padStart(2, '0')} AM`;
  S.labels.readout = ra > 0.01 ? { a: ra, text: `${Math.round(S.p)} ATM`, sub: S.p >= 270 ? [`≈ ${(Math.round(S.p * 14.7 / 100) * 100).toLocaleString('en-US')} PSI`, clock] : [clock],
    color: S.p > 150 ? '#ff4b33' : S.p > 40 ? '#ff9a3c' : '#ffffff', shake: t > 8.6 && t < 10.15 ? 1 : 0 } : 0;
  return S;
}
