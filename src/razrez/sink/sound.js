// «Воняет из раковины» — sounds (assets/sounds, CREDITS.md). The owner 2026-12-20: water's gurgle under the gas was wrong — gas makes no
// sound of water: a soft draught of air (the wind recording, muffled) while the gas comes out, the room quiet once the seal holds;
// water only while the tap runs; the hose's snap out of the cuff, the trap's snap on, the ding of ✓
import { DUR, T } from './film.js';
const NAMES = { air: ['wind-0'], pour: ['water_pour-0'], off: ['snap-0'], on: ['snap-1'], tap: ['tap-0'], ding: ['cash-0'] };
const cl = (x) => Math.max(0, Math.min(1, x));
export const SINK_SOUND = { NAMES, DUR,
  EVENTS: [[T.hoseOut[0], 'off', 0.8, 1], [T.seatUp[1] - 0.05, 'on', 0.9, 1], [T.tapOn - 0.1, 'tap', 0.5, 1], [T.win, 'ding', 0.7, 1]],
  loops: [{ name: 'air', gain: (t) => 0.5 * (t < T.seal ? 1 : 0.2 + 0.8 * Math.max(0, 1 - (t - T.seal) / 1.0)) },
    { name: 'pour', gain: (t) => 0.55 * cl((t - T.tapOn) / 0.15) * (1 - cl((t - T.tapOff) / 0.3)) }] };
