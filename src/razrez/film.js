// The film's clock (docs/ideas/razrez.md «Серия «Потеют окна»», docs/films.md «Формат «Разрез»»): one camera plan, LOOP seconds, the
// same camera and the same clock in both takes (the owner films each and cuts them side by side or one after the other himself).
//   wrong — the story: the sill shuts the warm air off the glass → a night in hours, then a month in days: the dew, the runs, the water,
//           ice in the corners, the mould → a grille is cut into the sill → it dries, the mould fades over two weeks;
//   right — the same seconds with the grille in from the start: the glass stays dry.
// Time is shown only by the day and the night outside and the room's lamp (the owner: no calendar, no numbers over the picture).
import { LOOP } from './air.js';

const cl = (x) => Math.max(0, Math.min(1, x));
const ease = (x) => { x = cl(x); return x * x * (3 - 2 * x); };
// k of t over [a, b], eased
const seg = (t, a, b) => ease((t - a) / (b - a));
// a fade in at a … a+d, out at b … b+d
const win = (t, a, b, d = 0.35) => cl((t - a) / d) * (1 - cl((t - b) / d));

// the beats (s)
export const BEAT = { zoomIn: [2.0, 3.0], night: [3.0, 5.0], month: [5.0, 7.5], hold: [7.5, 8.3], toSill: [8.3, 9.3], work: [9.3, 11.0],
  toWide: [11.0, 12.0], dryDay: [11.0, 12.5], weeks: [12.5, 14.0], end: [14.0, LOOP] };

// the hour on the scene's own clock (continuous; its value mod 24 is the time of day): noon at the start and at the end
function hourAt(t) {
  if (t < 2.2) return 12;
  if (t < 3) return 12 + 6 * seg(t, 2.2, 3);                  // (dusk falls as the camera goes in)
  if (t < 5) return 18 + 14 * ((t - 3) / 2);                  // the first night, in hours: 18:00 → 08:00
  if (t < 7.5) return 32 + 96 * ((t - 5) / 2.5);              // the month: four days and nights seen (~4 cycles in 2,5 s — docs/films.md §9)
  if (t < 8.3) return 128 + 4 * seg(t, 7.5, 8.3);            // → noon: the work by daylight
  if (t < 11) return 132;
  // after the grille the clock goes slow at first (the realist: the haze goes in 20–60 min, the bead's water in 2–6 h, the puddles in
  // 6–12 h — not «a day» for the haze): noon → 14:00 → dusk 18:00 → midnight, then days for the mould
  if (t < 11.8) return 132 + 2 * ((t - 11) / 0.8);
  if (t < 12.1) return 134 + 4 * ((t - 11.8) / 0.3);
  if (t < 12.5) return 138 + 6 * ((t - 12.1) / 0.4);
  if (t < 14) return 144 + 84 * ((t - 12.5) / 1.5);           // then days (two weeks for the mould — three and a half cycles seen)
  return 228;
}

// the owner 2026-12-16: few captions — the camera makes the point (it goes down to where the sill stops the air); that the air is warm
// the arrows' colour says. Captions only for what the picture can't say by itself: how much of the glass, the mould's month.
function core(t, take) {
  const S = { hour: hourAt(t), labels: {} };
  // ---- the camera: wide → down under the sill's nose (the air stopped by it) → the close-up of the glass's corner → the sill (the work)
  // → under the sill again (the air now through the grille) → wide
  if (t < 0.6) S.shot = ['wide', 'wide', 0];
  else if (t < 1.5) S.shot = ['wide', 'under', seg(t, 0.6, 1.5)];
  else if (t < 2.2) S.shot = ['under', 'under', 0];
  else if (t < 3.0) S.shot = ['under', 'close', seg(t, 2.2, 3.0)];
  else if (t < 8.3) S.shot = ['close', 'close', 0];
  else if (t < 9.3) S.shot = ['close', 'sill', seg(t, 8.3, 9.3)];
  else if (t < 11) S.shot = ['sill', 'sill', 0];
  else if (t < 11.8) S.shot = ['sill', 'under', seg(t, 11, 11.8)];
  else if (t < 12.3) S.shot = ['under', 'under', 0];
  else if (t < 13.3) S.shot = ['under', 'wide', seg(t, 12.3, 13.3)];
  else S.shot = ['wide', 'wide', 0];
  // ---- the arrows: in the wide and the under-the-sill shots (not over the glass's close-up, nor over the work)
  S.airA = t < 2.7 ? 1 - seg(t, 2.2, 2.7) : t < 11.0 ? 0 : seg(t, 11.0, 11.6);
  if (take === 'right') {
    S.grille = 1; S.mix = 1;
    S.dew = { wetness: 0, age: 0, dry: 0, ice: 0 }; S.stain = {};
    S.labels = {};   // (the owner 2026-12-16: no «no condensation» — the dry glass says it)
    return S;
  }
  // ---- the story
  // the grille (the owner 2026-12-16: not the whole fitting — the film is not about it): it comes down into the sill and seats with a click
  const fixed = t >= 10.4;
  // (the slot in the sill first, then the grille into it: down 140 mm with growing speed 9,8–10,3, the last 2–3 mm into the groove in a
  // frame or two, the click on that frame — 10,4)
  S.grille = t >= 9.8 ? 1 : 0; S.slot = t >= 9.6 ? 1 : 0;
  S.grilleDrop = t >= 10.4 ? 0 : t >= 10.3 ? 0.02 : 0.02 + 0.98 * (1 - Math.pow(cl((t - 9.8) / 0.5), 2)); S.click = fixed;
  S.mix = fixed ? seg(t, 10.5, 11.1) : 0;
  const wet = seg(t, 3.0, 5.0), age = t < 5 ? 0.35 * seg(t, 3, 5) : 0.35 + 0.65 * cl((t - 5) / 2.5);
  // after the grille: the haze goes in tens of minutes, the drops shrink where they sit, the frame in hours, the puddles in 6–12 h
  // (the realist) — here over the first day, gently; the mould greys and shrinks from its edges over the two weeks
  // the haze and the drops 11,1–11,7 (the first ~1,5 h), in the order the jet reaches; the bead's water 11,8–12,1 (2–6 h); the puddles
  // 12,1–12,5 (6–12 h); the ice last — it shrinks into its corner 11,9–12,3 (the coldest spot; a lens of water left on it a moment)
  const dry = fixed ? cl((t - 11.1) / 0.6) : 0;
  S.dew = { wetness: wet, age, dry, ice: seg(t, 5.0, 6.5) * (1 - seg(t, 11.9, 12.3)) };
  const mould = seg(t, 5.8, 7.5) * (1 - seg(t, 12.8, 14.2)), grey = seg(t, 12.6, 13.8);
  S.stain = { mould, grey, roll: seg(t, 5.0, 7.0) * (1 - seg(t, 11.8, 12.1)), puddle: seg(t, 5.5, 7.5) * (1 - seg(t, 12.1, 12.5)) };
  S.labels = { dew: win(t, 5.2, 8.1), mold: win(t, 6.9, 8.1) };
  return S;
}

// the loop (the owner 2026-12-16: «делай»): the last second rewinds the whole film back to its first frame — the camera flies back
// along its path, the grille comes out, the dew and the mould pass back; the day held at noon (no strobing of days in a second)
export const REWIND = 1.0;
export function stateAt(t, take) {
  t = t % LOOP; if (t < 0) t += LOOP;   // (not (t % L + L) % L: 10,4 would come back as 10,3999…)
  const r0 = LOOP - REWIND;
  if (t < r0) return core(t, take);
  const tp = r0 * (1 - ease((t - r0) / REWIND));
  const S = core(tp, take); S.hour = 12; S.labels = {}; S.rewind = (t - r0) / REWIND;
  return S;
}
