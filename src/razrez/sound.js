// The sounds (docs/films.md §7: only the sounds of the thing — no music, no voice; the realist: the radiator doesn't gurgle, only ticks
// as it warms; a drop now and then; the wind outside muffled). All recordings (assets/sounds, Freesound CC0 / CC BY, CREDITS.md): the
// wind inside a house, the radiator's ticks, drops, the grille's snap. On the film's clock: live (each frame plays what its time passed)
// and offline (the whole film rendered for the recorded video).
import { DUR } from './film.js';

const NAMES = { wind: ['wind-0'], click: ['snap-0'], drip: ['drip-0', 'drip-1'], tick: ['radtick-0', 'radtick-1', 'radtick-2'] };
// the events: [t, kind, gain, rate]
export const EVENTS = (() => {
  let s = 0x51ed2701; const R = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const E = [];
  for (const t of [0.35, 0.9, 1.6, 2.4, 15.1, 15.9]) E.push([t, 'tick', 0.22, 1.6 + 0.5 * R()]);      // (the radiator warming)
  for (let t = 7.0; t < 10.6; t += 0.25 + 0.4 * R()) E.push([t, 'drip', 0.18 + 0.12 * R(), 0.9 + 0.25 * R()]);   // (the runs reaching the bead)
  E.push([14.3, 'click', 1.0, 1]);                                                                   // (the grille seats)
  return E.sort((a, b) => a[0] - b[0]);
})();

async function loadAll(ctx) {
  const buf = {};
  for (const [k, list] of Object.entries(NAMES)) buf[k] = await Promise.all(list.map(async (n) => ctx.decodeAudioData(await (await fetch(`assets/sounds/${n}.mp3`)).arrayBuffer())));
  return buf;
}
function play(ctx, dest, b, at, gain, rate) { const s = ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = rate; const g = ctx.createGain(); g.gain.value = gain; s.connect(g).connect(dest); s.start(at); }
function wind(ctx, dest, b, at = 0) { const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700; const g = ctx.createGain(); g.gain.value = 0.22; s.connect(lp).connect(g).connect(dest); s.start(at); return s; }
const pick = (a, i) => a[i % a.length];

export function buildSound() {
  let ctx = null, buf = null, last = -1;
  async function start() {
    if (ctx) { ctx.resume(); return; }
    ctx = new (window.AudioContext || window.webkitAudioContext)(); buf = await loadAll(ctx); wind(ctx, ctx.destination, buf.wind[0]);
  }
  // step(t): what lies between the last frame's time and this one's
  function step(t) {
    if (!buf) return;
    if (last < 0 || t < last || t - last > 1) { last = t; return; }   // (a restart or a jump: nothing)
    EVENTS.forEach(([x, k, g, r], i) => { if (x > last && x <= t) play(ctx, ctx.destination, pick(buf[k], i), 0, g, r); });
    last = t;
  }
  return { start, step, reset() { last = -1; } };
}
// the whole film's sound, rendered (for the recorded video): an AudioBuffer of DUR seconds
export async function renderSound(rate = 48000) {
  const oc = new OfflineAudioContext(2, Math.ceil(DUR * rate), rate), buf = await loadAll(oc);
  wind(oc, oc.destination, buf.wind[0]);
  EVENTS.forEach(([x, k, g, r], i) => play(oc, oc.destination, pick(buf[k], i), x, g, r));
  return oc.startRendering();
}
