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
  if (t < 2) return 12;
  if (t < 3) return 12 + 6 * seg(t, 2, 3);                    // (dusk falls as the camera goes in)
  if (t < 5) return 18 + 14 * ((t - 3) / 2);                  // the first night, in hours: 18:00 → 08:00
  if (t < 7.5) return 32 + 96 * ((t - 5) / 2.5);              // the month: four days and nights seen (~4 cycles in 2,5 s — docs/films.md §9)
  if (t < 8.3) return 128 + 4 * seg(t, 7.5, 8.3);            // → noon: the work by daylight
  if (t < 11) return 132;
  if (t < 12.5) return 132 + 24 * ((t - 11) / 1.5);           // the first day with the grille, in hours
  if (t < 14) return 156 + 72 * ((t - 12.5) / 1.5);           // then days (two weeks — three cycles seen)
  return 228;
}

export function stateAt(t, take) {
  t = ((t % LOOP) + LOOP) % LOOP;
  const S = { hour: hourAt(t), labels: {} };
  // ---- the camera: wide → close (the left sash's bottom corner, the reveal's) → the sill (the work) → wide
  if (t < 2) S.shot = ['wide', 'wide', 0];
  else if (t < 3) S.shot = ['wide', 'close', seg(t, 2, 3)];
  else if (t < 8.3) S.shot = ['close', 'close', 0];
  else if (t < 9.3) S.shot = ['close', 'sill', seg(t, 8.3, 9.3)];
  else if (t < 11) S.shot = ['sill', 'sill', 0];
  else if (t < 12) S.shot = ['sill', 'wide', seg(t, 11, 12)];
  else S.shot = ['wide', 'wide', 0];
  // ---- the arrows: in the wide shots (out as the camera goes in, back as it comes out)
  S.airA = t < 2.6 ? 1 - seg(t, 2.0, 2.6) : t < 11.0 ? 0 : seg(t, 11.0, 11.8);   // (not over the work at the sill)
  if (take === 'right') {
    S.grille = 1; S.mix = 1;
    S.dew = { wetness: 0, age: 0, dry: 0, ice: 0 }; S.stain = {};
    S.labels = { grille: win(t, 0.3, 2.0), onglass: win(t, 0.7, 2.0), nodew: win(t, 5.2, 8.1), grille2: win(t, 9.5, 10.8), onglass2: win(t, 12.3, 15.2) };
    return S;
  }
  // ---- the story
  const fixed = t >= 10.8;                     // (the grille pressed in: the work's click — part 5 makes the work itself)
  S.grille = fixed ? 1 : 0; S.work = t >= 9.3 && t < 11 ? (t - 9.3) / 1.7 : null;
  S.mix = fixed ? seg(t, 10.9, 11.5) : 0;
  const wet = seg(t, 3.0, 5.0), age = t < 5 ? 0.35 * seg(t, 3, 5) : 0.35 + 0.65 * cl((t - 5) / 2.5);
  // after the grille: the haze goes in tens of minutes, the drops shrink where they sit, the frame in hours, the puddles in 6–12 h
  // (the realist) — here over the first day's 1,5 s, gently; the mould greys and shrinks from its edges over the two weeks
  const dry = fixed ? seg(t, 11.0, 12.0) : 0;
  S.dew = { wetness: wet, age, dry: dry * 1.0, ice: seg(t, 5.0, 6.5) * (1 - seg(t, 11.0, 11.5)) };
  const mould = seg(t, 5.8, 7.5) * (1 - seg(t, 12.5, 14.0)), grey = seg(t, 12.3, 13.6);
  S.stain = { mould, grey, roll: seg(t, 5.0, 7.0) * (1 - seg(t, 11.3, 12.2)), puddle: seg(t, 5.5, 7.5) * (1 - seg(t, 11.5, 12.5)) };
  S.labels = { hot: win(t, 0.3, 2.0), sill: win(t, 0.7, 2.0), room: win(t, 1.1, 2.0), dew: win(t, 5.2, 8.1), ice: win(t, 6.3, 8.1), mold: win(t, 6.9, 8.1),
    grille2: win(t, 10.7, 11.6), onglass2: win(t, 12.3, 15.2), dry: win(t, 13.0, 15.2) };
  return S;
}
