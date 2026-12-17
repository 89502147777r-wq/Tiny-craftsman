// Series 2's sounds (only real recordings — assets/sounds, CREDITS.md): the wind outside muffled; the pot boiling all along (louder as
// the camera comes to the stove), its lid rattling in short bursts every 2–4 s; a click as each supply valve seats; the clock ticking fast
// while the film runs fast (the realist 2026-12-17).
import { DUR } from './film.js';

const NAMES = { wind: ['wind-0'], click: ['snap-0', 'snap-1'], boil: ['boil-0'], lid: ['lid-0'], tick: ['clocktick-0'],
  // v2's accents (real recordings, CREDITS.md; the owner 2026-12-17: no music, no voice): the camera's moves, the captions, the door's reveal
  whoosh: ['fx_whoosh-0'], riser: ['fx_riser-0'], hit: ['fx_hit-0'], pop: ['fx_pop-0'], air: ['fx_airhiss-0'], paper: ['fx_paper-0'] };
export const EVENTS = (() => {
  let s = 0x1d2e3f41; const R = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const E = [[5.95, 'click', 0.9, 1], [8.15, 'click', 0.8, 1.08]];   // (the valves seat)
  // (a recording's own peak: whoosh 0,3 s; riser 0,8 s, it ends at 1,0 s)
  E.push([0.5, 'pop', 0.55, 0.9], [3.2, 'pop', 0.5, 1], [12.4, 'pop', 0.55, 1.1], [16.6, 'pop', 0.5, 1]);   // (the captions)
  E.push([1.9, 'whoosh', 0.5, 1], [4.8, 'whoosh', 0.3, 1.15], [7.4, 'whoosh', 0.3, 1.1], [11.5, 'whoosh', 0.5, 0.9], [15.2, 'whoosh', 0.4, 1], [18.5, 'whoosh', 0.3, 1.05]);   // (the cuts at 2,2 and 11,8 peak on the cut; the moves)
  E.push([2.3, 'air', 0.18, 0.8]);                                    // (the cold threads through the seals)
  E.push([10.3, 'riser', 0.55, 1], [11.15, 'hit', 0.6, 1.1]);   // (no hiss at the gap: a natural draft of 1–5 Pa is silent — the realist)
  E.push([12.0, 'paper', 0.6, 1]);                                    // (the paper flapping onto the louvres, 12,0–12,5)   // (into the door; the gap opens — it draws)
  for (let t = 0.6; t < DUR - 0.5; t += 2 + 2 * R()) for (let k = 0; k < 2 + Math.floor(R() * 3); k++) E.push([t + k * 0.09, 'lid', 0.1 + 0.06 * R(), 0.95 + 0.1 * R()]);
  for (let t = 12.6; t < DUR - 0.05; t += 0.11) E.push([t, 'tick', 0.16, 1.15]);
  return E.sort((a, b) => a[0] - b[0]);
})();
const cl = (x) => Math.max(0, Math.min(1, x));
export const VENT_SOUND = { NAMES, EVENTS, DUR, wind: 0.14,
  loops: [{ name: 'boil', gain: (t) => 0.22 + 0.2 * (1 - cl((t - 2.2) / 2)) + 0.15 * cl((t - 11.8) / 0.3) * (1 - cl((t - 14.8) / 2)) + 0.2 * cl((t - 18.6) / 1.4) }] };
