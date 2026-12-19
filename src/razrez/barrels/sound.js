// The water test's sounds (assets/sounds, CREDITS.md): the valve's click, the hose's rush from the nozzle, the water pouring in
import { DUR } from './film.js';
const cl = (x) => Math.max(0, Math.min(1, x));
const NAMES = { click: ['snap-0'], water: ['water-0'], pour: ['water_pour-0'] };
export const BARRELS_SOUND = { NAMES, DUR, EVENTS: [[0.3, 'click', 0.7, 0.8], [0.58, 'click', 0.5, 0.6]],
  loops: [{ name: 'water', gain: (t) => 0.55 * cl((t - 0.6) / 0.08) }, { name: 'pour', gain: (t) => 0.5 * cl((t - 0.92) / 0.1) }] };
