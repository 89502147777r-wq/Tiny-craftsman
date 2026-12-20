// «Воняет из раковины» — sounds (assets/sounds, CREDITS.md): a low gurgle of the sewer from the first frame (quiet while the seal holds),
// the hose's snap off, the trap's snap on, the tap's water into the bowl, the ding of ✓
import { DUR, T } from './film.js';
const NAMES = { water: ['water-0'], pour: ['water_pour-0'], off: ['snap-0'], on: ['snap-1'], tap: ['tap-0'], ding: ['cash-0'] };
const cl = (x) => Math.max(0, Math.min(1, x));
export const SINK_SOUND = { NAMES, DUR,
  EVENTS: [[T.hoseOff[0], 'off', 0.8, 1], [T.seat[0] + 0.25, 'on', 0.9, 1], [T.tapOn - 0.1, 'tap', 0.5, 1], [T.win, 'ding', 0.7, 1]],
  loops: [{ name: 'water', gain: (t) => 0.32 * (t < T.hoseOff[1] ? 1 : 0.15) },
    { name: 'pour', gain: (t) => 0.55 * cl((t - T.tapOn) / 0.15) * (1 - cl((t - T.tapOff) / 0.3)) }] };
