// Series 3's sounds (only real recordings — assets/sounds, CREDITS.md; no music, no voice — docs/films.md §7): the wind outside (louder on
// the exterior), the copper groaning (quietly) as it swells, the split (a dry snap ≤ 0,1 s + a dark hit + the sub), the water gurgling out
// (in bursts, 4–5 a second: the air gets in by the same split — the realist), the pipe and its clips clicking as they cool (ice grows in
// silence), the gauge's ratchet ticks while the needle climbs, whooshes on the cuts, a pop on each caption, the tap's drops in the fix.
import { DUR, pressureAt } from './film.js';

const NAMES = { wind: ['wind-0'], gust: ['wind-0'], spray: ['spray-0'], burst: ['fx_snap-0'], groan: ['fx_groan-0'], click: ['clocktick-0'], tick: ['clocktick-0'], drip: ['drip-0', 'drip-1'],
  whoosh: ['fx_whoosh-0'], riser: ['fx_riser-0'], hit: ['fx_hit-0'], sub: ['fx_sub-0'], pop: ['fx_pop-0'], foam: ['fabric-0'], thud: ['thud-0'],
  ding: ['fx_ding-0'], error: ['fx_error-0'], glug: ['glug-0'], howl: ['windpipe-0'], ring: ['fx_pipering-0'] };
export const EVENTS = (() => {
  const E = [];
  // the hook: it swells (groan), splits at 0,8
  E.push([0.05, 'groan', 0.3, 1.15], [0.8, 'burst', 0.9, 1], [0.8, 'hit', 0.55, 1.1], [0.8, 'sub', 0.45, 1], [0.8, 'ring', 0.45, 1]);
  // the cuts (a whoosh peaks 0,3 s after its start) and the captions
  for (const c of [1.6, 2.9, 4.2, 6.8, 11.2, 16.2]) E.push([c - 0.3, 'whoosh', 0.45, c === 16.2 ? 0.9 : 1]);
  E.push([12.8, 'whoosh', 0.25, 1.1], [9.0, 'whoosh', 0.2, 1.2]);   // (the moves)
  for (const c of [1.85, 4.9, 11.8, 16.25]) E.push([c, 'pop', 0.5, 1]);
  // (the owner 2026-12-18, as in the viral right/wrong reels: an «error» buzz on what is wrong — the water trapped, the burst; a «ding» on
  // the fix)
  E.push([7.0, 'error', 0.4, 1], [10.3, 'error', 0.45, 1], [15.0, 'ding', 0.5, 1]);
  // the crawlspace in the frost (4,2–6,8): the copper and its clips click now and then as they cool — low, irregular
  for (const [t, g, r] of [[4.5, 0.16, 0.55], [5.2, 0.12, 0.62], [5.75, 0.14, 0.5], [6.45, 0.1, 0.58]]) E.push([t, 'click', g, r]);
  // the gauge's ticks: one per 8 atm climbed (6,8–9,5) — faster and faster
  for (let p = 32, t = 5.7; p <= 275; p += 8) { while (pressureAt(t) < p && t < 9.5) t += 0.005; if (t >= 6.75) E.push([t, 'tick', 0.22, 1.5 + p / 400]); }
  // the copper giving (the groans), the rise to the split at 10,1
  E.push([8.1, 'groan', 0.18, 1], [9.3, 'groan', 0.28, 0.9], [9.1, 'riser', 0.55, 1]);
  E.push([10.1, 'burst', 0.9, 0.95], [10.1, 'hit', 0.7, 1], [10.1, 'sub', 0.6, 1], [10.15, 'thud', 0.25, 1.2], [10.1, 'ring', 0.5, 0.95]);
  // the fix: the drops into the sink, the insulation sliding on, the vent's plug pushed in
  for (let t = 11.75 + 0.55 + 0.05; t < 16.2; t += 0.55) E.push([t, 'drip', 0.3, 1.1]);
  // (the vent's cover slid shut 14,7–15,1; the insulation's pieces snapped on, one by one from 15,0)
  E.push([15.05, 'thud', 0.3, 1.3]); for (let i = 0; i < 4; i++) E.push([15.0 + i * 0.1 + 0.13, 'foam', 0.3, 1.2 + 0.05 * i]);
  return E.sort((a, b) => a[0] - b[0]);
})();
const cl = (x) => Math.max(0, Math.min(1, x));
export const gurgle = (j) => 0.25 + 0.75 * Math.pow(Math.max(0, Math.sin(2 * Math.PI * 4.5 * j + 1.2)), 0.6);
export const PIPES_SOUND = { NAMES, EVENTS, DUR, wind: 0.12,
  loops: [
    // the run-out after each split (0,8 s; 10,12 s): gurgling — 4,5 bursts a second (the jet's pulse, scene.js), fading as the riser empties
    { name: 'spray', gain: (t) => { const j = t >= 0.8 && t < 1.6 ? t - 0.8 : t >= 10.12 && t < 11.2 ? t - 10.12 : -1; return j < 0 ? 0 : 0.34 * cl(j / 0.03) * (1 - 0.6 * cl(j / 2.5)) * gurgle(j) * (1 - 0.6 * cl(j / 0.3)); } },
    // (the riser siphoning out through the split: glugs, the air going in by the same hole — the owner 2026-12-18)
    { name: 'glug', gain: (t) => { const j = t >= 0.8 && t < 1.6 ? t - 0.8 : t >= 10.12 && t < 11.2 ? t - 10.12 : -1; return j < 0 ? 0 : 0.5 * cl((j - 0.1) / 0.15) * gurgle(j); } },
    // (the frost air blowing in through the open vent: a draft's howl in its channel — 4,2–6,8; quieter in the fix till it is shut)
    { name: 'howl', gain: (t) => (t >= 4.2 && t < 6.8 ? 0.8 : t >= 14.5 && t < 15.05 ? 0.3 : 0) },
    // the wind outside: the exterior loud, the crawlspace by the open vent a little
    { name: 'gust', gain: (t) => (t >= 1.6 && t < 4.2 ? 0.3 : t >= 4.2 && t < 6.8 ? 0.15 : t >= 11.2 && t < 15.2 ? 0.08 : 0) },
  ] };
