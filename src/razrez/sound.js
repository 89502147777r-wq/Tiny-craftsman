// The sounds (docs/films.md §7: only the sounds of the thing — no music, no voice; the realist: the radiator doesn't gurgle, only ticks
// as it warms; a drop now and then; the wind outside muffled). All recordings (assets/sounds, Freesound CC0 / CC BY, CREDITS.md): the
// wind inside a house, the radiator's ticks, drops, the grille's snap. On the film's clock: live (each frame plays what its time passed)
// and offline (the whole film rendered for the recorded video). Each series gives its own {NAMES, EVENTS, DUR} (this file's — «Потеют
// окна»; src/razrez/vent/sound.js — «Не тянет вытяжка»).
import { DUR } from './film.js';

const NAMES = { wind: ['wind-0'], click: ['snap-0'], drip: ['drip-0', 'drip-1'], tick: ['radtick-0', 'radtick-1', 'radtick-2'],
  // the film's accents (the owner 2026-12-17: «выделять моменты кинематографичными эффектами… настоящие звуки», no music, no voice):
  // Freesound recordings (CREDITS.md), trimmed, peaks at −3 dB; the whole mix is brought to −14 LUFS by scripts/razrez-video.mjs
  whoosh: ['fx_whoosh-0'], riser: ['fx_riser-0'], hit: ['fx_hit-0'], sub: ['fx_sub-0'], freeze: ['fx_freeze-0'], pop: ['fx_pop-0'], air: ['fx_airhiss-0'] };
// the events: [t, kind, gain, rate]
export const EVENTS = (() => {
  let s = 0x51ed2701; const R = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const E = [];
  for (const t of [0.35, 0.9, 1.6, 2.4, 18.4, 19.2]) E.push([t, 'tick', 0.22, 1.6 + 0.5 * R()]);      // (the radiator warming)
  for (let t = 7.0; t < 12.2; t += 0.25 + 0.4 * R()) E.push([t, 'drip', 0.18 + 0.12 * R(), 0.9 + 0.25 * R()]);   // (the runs reaching the bead)
  E.push([17.2, 'click', 1.0, 1]);                                                                   // (the grille seats)
  // the accents, each on its event (a recording's own peak: whoosh 0,3 s, riser 0,8 s — it ends at 1,0 s, freeze 0,9 s):
  E.push([3.2, 'whoosh', 0.45, 1], [12.6, 'whoosh', 0.45, 0.9], [17.7, 'whoosh', 0.35, 1.1]);         // (the camera's moves peak)
  E.push([6.9, 'freeze', 0.45, 1]);                                                                  // (the ice in the corners, 7,0–8,6)
  E.push([7.9, 'pop', 0.5, 1]);                                                                      // (CONDENSATION comes in)
  E.push([10.05, 'riser', 0.6, 1], [11.0, 'hit', 0.8, 1], [10.95, 'sub', 0.55, 1]);                  // (into the mould: MOLD at 11,0)
  E.push([17.3, 'air', 0.3, 1]);                                                                     // (the air goes through the grille)
  return E.sort((a, b) => a[0] - b[0]);
})();

export const WINDOWS_SOUND = { NAMES, EVENTS, DUR, wind: 0.22 };

async function loadAll(ctx, NAMES) {
  const buf = {};
  for (const [k, list] of Object.entries(NAMES)) buf[k] = await Promise.all(list.map(async (n) => ctx.decodeAudioData(await (await fetch(`assets/sounds/${n}.mp3`)).arrayBuffer())));
  return buf;
}
function play(ctx, dest, b, at, gain, rate) { const s = ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = rate; const g = ctx.createGain(); g.gain.value = gain; s.connect(g).connect(dest); s.start(at); }
function wind(ctx, dest, b, at = 0, gain = 0.22) { const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700; const g = ctx.createGain(); g.gain.value = gain; s.connect(lp).connect(g).connect(dest); s.start(at); return s; }
const pick = (a, i) => a[i % a.length];

export function buildSound(spec = WINDOWS_SOUND) {
  const { NAMES: N, EVENTS: E } = spec;
  let ctx = null, buf = null, last = -1, loops = [];
  async function start() {
    if (ctx) { ctx.resume(); return; }
    ctx = new (window.AudioContext || window.webkitAudioContext)(); buf = await loadAll(ctx, N); if (buf.wind) wind(ctx, ctx.destination, buf.wind[0], 0, spec.wind);
    // (the series' loops on the film's clock — e.g. the pot's boil: each a looped recording, its gain set every frame by gain(t))
    loops = (spec.loops || []).map((L) => { const s = ctx.createBufferSource(); s.buffer = buf[L.name][0]; s.loop = true; const g = ctx.createGain(); g.gain.value = 0; s.connect(g).connect(ctx.destination); s.start(); return { L, g }; });
  }
  // step(t): what lies between the last frame's time and this one's
  function step(t) {
    if (!buf) return;
    for (const { L, g } of loops) g.gain.setTargetAtTime(L.gain(t), ctx.currentTime, 0.05);
    if (last < 0 || t < last || t - last > 1) { last = t; return; }   // (a restart or a jump: nothing)
    E.forEach(([x, k, g, r], i) => { if (x > last && x <= t) play(ctx, ctx.destination, pick(buf[k], i), 0, g, r); });
    last = t;
  }
  return { start, step, reset() { last = -1; } };
}
// the whole film's sound, rendered (for the recorded video): an AudioBuffer of DUR seconds
export async function renderSound(rate = 48000, spec = WINDOWS_SOUND) {
  const oc = new OfflineAudioContext(2, Math.ceil(spec.DUR * rate), rate), buf = await loadAll(oc, spec.NAMES);
  if (buf.wind) wind(oc, oc.destination, buf.wind[0], 0, spec.wind);
  spec.EVENTS.forEach(([x, k, g, r], i) => play(oc, oc.destination, pick(buf[k], i), x, g, r));
  for (const L of spec.loops || []) { const s = oc.createBufferSource(); s.buffer = buf[L.name][0]; s.loop = true; const g = oc.createGain();
    for (let t = 0; t <= spec.DUR; t += 0.02) g.gain.setValueAtTime(L.gain(t), t); s.connect(g).connect(oc.destination); s.start(0); }
  return oc.startRendering();
}
