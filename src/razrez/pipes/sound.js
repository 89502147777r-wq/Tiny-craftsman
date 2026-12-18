// Series 3's sounds (only real recordings — assets/sounds, CREDITS.md; no music, no voice — docs/films.md §7): the wind outside (louder on
// the exterior), the copper groaning as it swells, the split (an air hose letting go + a dark hit + the sub), the spray and the water
// running out, the ice crackling as the plug forms, the gauge's ratchet ticks while the needle climbs, whooshes on the cuts, a pop on each
// caption, the tap's drops in the fix.
import { DUR, pressureAt } from './film.js';

const NAMES = { wind: ['wind-0'], gust: ['wind-0'], spray: ['spray-0'], burst: ['fx_burst-0'], groan: ['fx_groan-0'], ice: ['fx_icecrack-0'], tick: ['clocktick-0'], drip: ['drip-0', 'drip-1'],
  whoosh: ['fx_whoosh-0'], riser: ['fx_riser-0'], hit: ['fx_hit-0'], sub: ['fx_sub-0'], pop: ['fx_pop-0'], foam: ['fabric-0'], thud: ['thud-0'] };
export const EVENTS = (() => {
  const E = [];
  // the hook: it swells (groan), splits at 0,8
  E.push([0.05, 'groan', 0.5, 1.15], [0.8, 'burst', 0.85, 1], [0.8, 'hit', 0.55, 1.1], [0.8, 'sub', 0.45, 1]);
  // the cuts (a whoosh peaks 0,3 s after its start) and the captions
  for (const c of [1.6, 4.2, 6.8, 11.2, 16.2]) E.push([c - 0.3, 'whoosh', 0.45, c === 16.2 ? 0.9 : 1]);
  E.push([12.8, 'whoosh', 0.25, 1.1], [9.0, 'whoosh', 0.2, 1.2]);   // (the moves)
  for (const c of [1.85, 4.9, 7.0, 11.8, 15.0, 16.25]) E.push([c, 'pop', 0.5, 1]);
  // the ice forming at the vent (4,4–5,7) — crackles; the plug in the fix (11,3)
  E.push([4.45, 'ice', 0.55, 1], [5.3, 'ice', 0.4, 0.9], [11.3, 'ice', 0.25, 1.05]);
  // the gauge's ticks: one per 8 atm climbed (6,8–9,5) — faster and faster
  for (let p = 32, t = 5.7; p <= 275; p += 8) { while (pressureAt(t) < p && t < 9.5) t += 0.005; if (t >= 6.75) E.push([t, 'tick', 0.22, 1.5 + p / 400]); }
  // the copper giving (the groans), the rise to the split at 10,1
  E.push([8.1, 'groan', 0.35, 1], [9.3, 'groan', 0.55, 0.9], [9.1, 'riser', 0.55, 1]);
  E.push([10.1, 'burst', 0.9, 0.95], [10.1, 'hit', 0.7, 1], [10.1, 'sub', 0.6, 1], [10.15, 'thud', 0.25, 1.2]);
  // the fix: the drops into the sink, the insulation sliding on, the vent's plug pushed in
  for (let t = 11.75 + 0.55 + 0.05; t < 16.2; t += 0.55) E.push([t, 'drip', 0.3, 1.1]);
  E.push([14.7, 'foam', 0.35, 1.1], [15.3, 'thud', 0.3, 1.3]);
  return E.sort((a, b) => a[0] - b[0]);
})();
const cl = (x) => Math.max(0, Math.min(1, x));
export const PIPES_SOUND = { NAMES, EVENTS, DUR, wind: 0.08,
  loops: [
    // the spray and the run-out after each split (0,8 s; 10,12 s), fading as the riser empties
    { name: 'spray', gain: (t) => { const j = t >= 0.8 && t < 1.6 ? t - 0.8 : t >= 10.12 && t < 11.2 ? t - 10.12 : -1; return j < 0 ? 0 : 0.55 * cl(j / 0.05) * (1 - 0.6 * cl(j / 1.2)); } },
    // the wind outside: the exterior loud, the crawlspace by the open vent a little
    { name: 'gust', gain: (t) => (t >= 1.6 && t < 4.2 ? 0.45 : t >= 4.2 && t < 6.8 ? 0.15 : t >= 11.2 && t < 15.2 ? 0.08 : 0) },
  ] };
