// Puzzle 1's sounds (assets/sounds, CREDITS.md): the valve, the water (silent while frozen), the freeze, the clock ticking over the «?»,
// the tape speeding up, the ding of the answer
import { DUR, stateAt, F } from './film.js';
const MARKS = { F0: F.F0, F2: F.F2, F3: F.F6 };
const cl = (x) => Math.max(0, Math.min(1, x));
const NAMES = { click: ['snap-0'], water: ['water-0'], pour: ['water_pour-0'], freeze: ['snap-1'], tick: ['clocktick-0'], ff: ['rewind-0'], ding: ['cash-0'] };
const run = (t) => { const S = stateAt(t); return S.frozen ? 0 : 1; };
export const PUZZLE1_SOUND = { NAMES, DUR,
  EVENTS: [[0.3, 'click', 0.7, 0.8], [0.58, 'click', 0.5, 0.6], [MARKS.F0, 'freeze', 0.8, 1], [MARKS.F0 + 0.5, 'tick', 0.5, 1], [MARKS.F0 + 1.5, 'tick', 0.5, 1],
    [MARKS.F0 + 2.3, 'tick', 0.5, 1], [MARKS.F2 + 0.15, 'ff', 0.35, 1.2], [MARKS.F3 + 0.1, 'ding', 0.7, 1]],
  loops: [{ name: 'water', gain: (t) => 0.4 * cl((t - 0.6) / 0.08) * run(t) }, { name: 'pour', gain: (t) => 0.45 * cl((t - 0.92) / 0.1) * run(t) * (t > MARKS.F3 + 0.5 ? cl(1 - (t - MARKS.F3 - 0.5) / 1.5) * 0.6 + 0.4 : 1) }] };
