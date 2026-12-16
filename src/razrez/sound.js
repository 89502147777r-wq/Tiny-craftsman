// The sounds (docs/films.md §7: only the sounds of the thing, no music, no voice; the realist 2026-12-16: the radiator doesn't gurgle —
// only its ticks as it warms; a drop's «tick» now and then; the wind outside muffled). Recordings from assets/sounds (Freesound CC0,
// CREDITS.md): the wind inside a house, a low click (the grille seating), a tape's rewind (the loop). Drops, the radiator's ticks and the
// grille's snap — recordings too (Freesound, CC0 / CC BY, cut to one event each). Played by the film's clock: each frame plays what its time passed.
import { LOOP } from './air.js';
import { REWIND } from './film.js';

export function buildSound() {
  let ctx = null, buf = {}, master = null, windSrc = null, last = -1, ready = false;
  const load = async (name) => { const r = await fetch(`assets/sounds/${name}.mp3`); return ctx.decodeAudioData(await r.arrayBuffer()); };
  async function start() {
    if (ctx) { ctx.resume(); return; }
    ctx = new (window.AudioContext || window.webkitAudioContext)(); master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
    [buf.wind, buf.click, buf.rewind] = await Promise.all(['wind-0', 'snap-0', 'rewind-0'].map(load));
    buf.drip = await Promise.all(['drip-0', 'drip-1'].map(load)); buf.tick = await Promise.all(['radtick-0', 'radtick-1', 'radtick-2'].map(load));
    ready = true;
    // the wind: looped, muffled by the glass (a low-pass), quiet
    windSrc = ctx.createBufferSource(); windSrc.buffer = buf.wind; windSrc.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700; const g = ctx.createGain(); g.gain.value = 0.22;
    windSrc.connect(lp).connect(g).connect(master); windSrc.start();
  }
  const play = (b, gain = 1, rate = 1) => { if (!ctx || !b) return; const s = ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = rate; const g = ctx.createGain(); g.gain.value = gain; s.connect(g).connect(master); s.start(); };
  // a drop and the radiator's tick: recordings (the owner 2026-12-16: real sounds, not made ones), a little varied in pitch and level
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const drop = (gain = 0.35) => play(pick(buf.drip), gain, 0.9 + Math.random() * 0.25);
  const tick = (gain = 0.22) => play(pick(buf.tick), gain, 1.6 + Math.random() * 0.5);   // (a struck radiator's first 0,1 s, quiet and higher: steel ticking as it warms)
  // the events by the film's time (s) — the same in both takes but the dew's, which the right take hasn't
  const TICKS = [0.35, 0.9, 1.6, 2.3];
  const DROPS = [4.4, 5.1, 5.5, 5.9, 6.2, 6.6, 6.9, 7.2, 7.6, 8.0];
  const crossed = (a, b, x) => (a <= b ? x > a && x <= b : x > a || x <= b);
  // step(t, take): play what lies between the last frame's time and this one's
  function step(t, take) {
    if (!ready) return; t = t % LOOP; if (t < 0) t += LOOP;
    if (last < 0 || Math.abs(t - last) > 1 && !crossed(last, t, 0)) { last = t; return; }   // (a jump: play nothing)
    for (const x of TICKS) if (crossed(last, t, x)) tick();
    if (take !== 'right') { for (const x of DROPS) if (crossed(last, t, x)) drop(0.18 + 0.1 * Math.random());
      if (crossed(last, t, 10.4)) play(buf.click, 1.0); }
    if (crossed(last, t, LOOP - REWIND)) play(buf.rewind, 0.55);
    last = t;
  }
  return { start, step, get ctx() { return ctx; } };
}
