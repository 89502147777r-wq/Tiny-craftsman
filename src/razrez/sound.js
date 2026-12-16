// The sounds (docs/films.md §7: only the sounds of the thing, no music, no voice; the realist 2026-12-16: the radiator doesn't gurgle —
// only its ticks as it warms; a drop's «tick» now and then; the wind outside muffled). Recordings from assets/sounds (Freesound CC0,
// CREDITS.md): the wind inside a house, a low click (the grille seating), a tape's rewind (the loop). The drops and the radiator's
// metal ticks are made here (WebAudio) — short enough to make well. Played by the film's clock: each frame plays what its time passed.
import { LOOP } from './air.js';
import { REWIND } from './film.js';

export function buildSound() {
  let ctx = null, buf = {}, master = null, windSrc = null, last = -1;
  const load = async (name) => { const r = await fetch(`assets/sounds/${name}.mp3`); return ctx.decodeAudioData(await r.arrayBuffer()); };
  async function start() {
    if (ctx) { ctx.resume(); return; }
    ctx = new (window.AudioContext || window.webkitAudioContext)(); master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
    [buf.wind, buf.click, buf.rewind] = await Promise.all(['wind-0', 'tap-0', 'rewind-0'].map(load));
    // the wind: looped, muffled by the glass (a low-pass), quiet
    windSrc = ctx.createBufferSource(); windSrc.buffer = buf.wind; windSrc.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700; const g = ctx.createGain(); g.gain.value = 0.22;
    windSrc.connect(lp).connect(g).connect(master); windSrc.start();
  }
  const play = (b, gain = 1, rate = 1) => { if (!ctx || !b) return; const s = ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = rate; const g = ctx.createGain(); g.gain.value = gain; s.connect(g).connect(master); s.start(); };
  // a drop: a short sine falling in pitch, a soft knock under it
  function drop(gain = 0.25) { if (!ctx) return; const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    const f = 1400 + Math.random() * 900; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 0.45, t + 0.05);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.003); g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    o.connect(g).connect(master); o.start(t); o.stop(t + 0.1); }
  // the radiator's tick: steel expanding — a dry click, a band of noise ~3 kHz, 12 ms
  function tick(gain = 0.18) { if (!ctx) return; const t = ctx.currentTime, n = ctx.sampleRate * 0.03 | 0, b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.004));
    const s = ctx.createBufferSource(); s.buffer = b; const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2600 + Math.random() * 1200; bp.Q.value = 3;
    const g = ctx.createGain(); g.gain.value = gain; s.connect(bp).connect(g).connect(master); s.start(t); }
  // the events by the film's time (s) — the same in both takes but the dew's, which the right take hasn't
  const TICKS = [0.35, 0.9, 1.6, 2.3];
  const DROPS = [4.4, 5.1, 5.5, 5.9, 6.2, 6.6, 6.9, 7.2, 7.6, 8.0];
  const crossed = (a, b, x) => (a <= b ? x > a && x <= b : x > a || x <= b);
  // step(t, take): play what lies between the last frame's time and this one's
  function step(t, take) {
    if (!ctx) return; t = ((t % LOOP) + LOOP) % LOOP;
    if (last < 0 || Math.abs(t - last) > 1 && !crossed(last, t, 0)) { last = t; return; }   // (a jump: play nothing)
    for (const x of TICKS) if (crossed(last, t, x)) tick();
    if (take !== 'right') { for (const x of DROPS) if (crossed(last, t, x)) drop(0.18 + 0.1 * Math.random());
      if (crossed(last, t, 10.4)) play(buf.click, 0.9, 1.15); }
    if (crossed(last, t, LOOP - REWIND)) play(buf.rewind, 0.55);
    last = t;
  }
  return { start, step, get ctx() { return ctx; } };
}
