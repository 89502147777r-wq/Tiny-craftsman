// Series 2's sounds (only real recordings — assets/sounds, CREDITS.md): the wind outside muffled; the pot boiling all along (louder as
// the camera comes to the stove); a click as each supply valve seats.
import { DUR } from './film.js';

const NAMES = { wind: ['wind-0'], click: ['snap-0', 'snap-1'], boil: ['boil-0'] };
export const EVENTS = [[14.85, 'click', 0.9, 1], [15.65, 'click', 0.8, 1.08]];
const cl = (x) => Math.max(0, Math.min(1, x));
export const VENT_SOUND = { NAMES, EVENTS, DUR, wind: 0.14,
  loops: [{ name: 'boil', gain: (t) => 0.22 + 0.2 * cl((t - 3.4) / 3) * (1 - cl((t - 9.4) / 3)) }] };
