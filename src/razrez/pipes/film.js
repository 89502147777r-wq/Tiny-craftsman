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
// the plinth's vent close: a set of its own 40 m off the cabin (plinth.js), its stones' front at z ≈ 0,02, the vent's middle at y ≈ 0,30
export const PL = E(-40, 0, 25);
const P = (x, y, z) => [PL[0] + x, PL[1] + y, PL[2] + z];
// the camera's places (m); focus — the distance in focus (default: to `at`), blur — the lens's opening (0 — all sharp)
export const SHOTS = {
  macro: { pos: [0.6, 0.335, 0.13], at: [0.452, 0.3, 0.03], fov: 30, blur: 1.8 },
  ext: { pos: E(-9.5, 2.6, 15.5), at: E(-0.6, 1.6, 0), fov: 38, blur: 0 },
  ext2: { pos: E(-9.2, 2.45, 15.0), at: E(-0.7, 1.5, 0.2), fov: 37, blur: 0 },
  // (the plinth's vent, pushed in on: from 1,1 m (the plinth, its snowy cap, the drift) to 0,65 (the grille ≤ 45 % of the width — the realist)
  plinth: { pos: P(0.42, 0.55, 1.1), at: P(0.0, 0.29, 0.0), fov: 35, blur: 0.35, push: true },
  plinth2: { pos: P(0.13, 0.4, 0.66), at: P(0.0, 0.29, 0.0), fov: 35, blur: 0.5 },
  vent: { pos: [-0.165, -0.3, 0.21], at: [-0.2, -0.336, 0.026], fov: 38, blur: 3.2 },
  // (the macro on the pipe cut open: 0,1 m off its axis, a little from above — the cut fills a third of the height; it tracks along the
  // run with the ice's front — set by iceCam)
  ice: { macro: true, fov: 34, blur: 1.0 },
  // (the fix at the vent: wider — its cover sliding shut over the louvers, the insulation snapping on the pipe in front)
  fixv: { pos: [-0.04, -0.28, 0.6], at: [-0.21, -0.37, 0.0], fov: 40, blur: 0.4 },
  gauge: { pos: [0.53, 0.65, 0.44], at: [0.452, 0.6, 0.12], fov: 30, blur: 0.8 },
  burst: { pos: [0.64, 0.36, 0.2], at: [0.452, 0.3, 0.035], fov: 32, blur: 1.6 },
  wide: { pos: [0.0, -0.12, 2.6], at: [-0.04, 0.12, 0], fov: 46, blur: 0.15 },
};
export const CUTS = [1.6, 2.9, 4.2, 6.8, 11.2, 16.2];
const CAM = [[0, 'macro'], [1.6, 'macro'], [1.6, 'ext'], [2.9, 'ext2'], [2.9, 'plinth'], [4.2, 'plinth2'], [4.2, 'vent'], [4.45, 'vent'], [5.1, 'ice'], [6.8, 'ice'], [6.8, 'gauge'], [9.0, 'gauge'], [9.8, 'burst'], [11.2, 'burst'],
  [11.2, 'wide'], [12.2, 'wide'], [14.5, 'fixv'], [16.2, 'fixv'], [16.2, 'macro'], [DUR, 'macro']];
// the macro's place along the run at t: −0,128 (the closing zips in from the left into the frame), then with the plug's end toward the tap
// (eased — the camera never chases the fast zip)
export const iceX = (t) => -0.128 + 0.15 * ease((t - 5.45) / 1.35);
function shot(n, t) { const A = SHOTS[n]; if (!A.macro) return A; const x = iceX(t), ry = -0.33, z = 0.026;
  return { pos: [x + 0.018, ry + 0.028, z + 0.1], at: [x, ry + 0.001, z], fov: A.fov, blur: A.blur }; }
export function cameraAt(t) {
  for (let i = 1; i < CAM.length; i++) if ((t < CAM[i][0] && CAM[i][0] > CAM[i - 1][0]) || i === CAM.length - 1) {
    const [ta, a] = CAM[i - 1], [tb, b] = CAM[i], k = cl((t - ta) / (tb - ta)), A = shot(a, t), B = shot(b, t);
    // (a hold creeps 2 % toward its subject — alive, not frozen; the hold that ends the film creeps back so its last frame is its first)
    if (a === b && SHOTS[a].macro) return { ...A, focus: Math.hypot(...A.pos.map((v, j) => v - A.at[j])) };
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
  S.xray = t >= 6.8 && t < 9.6 ? 1 - cl((t - 9.0) / 0.5) : t >= 11.2 && t < 16.2 ? cl((t - 11.25) / 0.3) : 0;
  // the crawlspace at the vent (4,2–6,8): the pipe cut open (its front half away), the freezing seen in the cut (ice.js): the hoarfrost
  // growing on the copper; the water supercooled, then the dendrites shooting out from the coldest wall (4,98, ~0,9 m/s, ≤ 0,2 m each
  // way — the cold part; seen in the macro); the solid annulus growing in from the wall (5,2–5,65, to 85 %); the plug closing from the middle (5,4–5,7, to
  // −0,4…−0,1), then its end creeping on toward the tap (plugAt), a long cone, the dendrites 15 mm ahead of it
  // (the cut opens with a wipe 4,45–4,75 — before it the pipe whole, copper; one pipe in the frame — the realist)
  S.cut = t >= 4.45 && t < 6.8 ? 1 : 0; S.cutW = S.cut ? ease((t - 4.45) / 0.3) : 0;
  if (S.cut) { const h = 0.15 * ease((t - 5.4) / 0.3), pl = t >= 5.7 ? plugAt(t) : h > 0.001 ? [-0.25 - h, -0.25 + h] : null;
    S.sec = { A: pl ? pl[0] * 1000 : 1, B: pl ? pl[1] * 1000 : 0, ann: 0.85 * ease((t - 5.2) / 0.45), nucW: Math.max(Math.min(200, (t - 4.98) * 900), pl ? (pl[1] + 0.25) * 1000 + 15 : -1),
      taper: t >= 5.7 ? 45 : 70, hoar: cl((t - 4.25) / 1.6), front: pl ? pl[1] : null }; }
  // the ice: from the pipe's wall in, at the vent (4,4–5,7 closes it — a plug); in the fix it is there till it thaws (S.plug)
  S.ice = t < 4.2 ? (t < 1.6 ? 1 : 0) : t < 11.2 ? cl((t - 4.4) / 1.3) : S.plug ? 1 : 0;
  S.frost = t < 4.2 ? 1 : t < 11.2 ? cl((t - 4.3) / 1.0) : 1;
  // the cold air through the vent (onto the pipe), till the vent is shut in the fix
  S.cold = t >= 4.2 && t < 6.8 ? cl((t - 4.3) / 0.4) : t >= 11.2 && t < 16.2 ? 1 - seg(t, 14.9, 15.05) : 0;
  // the fix: the tap a crack open (11,5) — a drop every 0,55 s; the vent's cover first (14,9–15,05), then the insulation snapped on (15,0–15,4)
  S.fix = t >= 11.2 && t < 16.2 ? 1 : 0;
  S.tapOpen = t >= 11.2 ? seg(t, 11.45, 11.75) : 0;
  S.drip = t >= 11.75 && t < 16.2 ? t - 11.75 : -1;
  S.insul = t >= 11.2 && t < 16.2 ? cl((t - 15.0) / 0.4) : 0;
  S.ventShut = t >= 11.2 && t < 16.2 ? seg(t, 14.9, 15.05) : 0;   // (shut in 0,15 s — on the thud, 15,05: the realist)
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
