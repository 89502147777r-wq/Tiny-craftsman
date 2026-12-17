// Series 2's sounds (only real recordings — assets/sounds, CREDITS.md): the wind outside muffled; the pot boiling all along (louder as
// the camera comes to the stove), its lid rattling in short bursts every 2–4 s; a click as each supply valve seats; the clock ticking fast
// while the film runs fast (the realist 2026-12-17).
import { DUR } from './film.js';

const NAMES = { wind: ['wind-0'], click: ['snap-0', 'snap-1'], boil: ['boil-0'], lid: ['lid-0'], tick: ['clocktick-0'] };
export const EVENTS = (() => {
  let s = 0x1d2e3f41; const R = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const E = [[13.65, 'click', 0.9, 1], [16.15, 'click', 0.8, 1.08]];
  for (let t = 0.8; t < DUR - 0.5; t += 2 + 2 * R()) for (let k = 0; k < 2 + Math.floor(R() * 3); k++) E.push([t + k * 0.09, 'lid', 0.1 + 0.06 * R(), 0.95 + 0.1 * R()]);
  for (let t = 19.8; t < DUR - 0.05; t += 0.11) E.push([t, 'tick', 0.16, 1.15]);
  return E.sort((a, b) => a[0] - b[0]);
})();
const cl = (x) => Math.max(0, Math.min(1, x));
export const VENT_SOUND = { NAMES, EVENTS, DUR, wind: 0.14,
  loops: [{ name: 'boil', gain: (t) => 0.22 + 0.2 * cl((t - 2.0) / 3) * (1 - cl((t - 7.4) / 3)) + 0.15 * cl((t - 20.0) / 2) }] };
