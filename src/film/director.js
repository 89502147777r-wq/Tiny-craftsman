import * as THREE from 'three';
import { trEn } from '../i18n/i18n.js';
import { machineButtons } from '../ui/ui.js';

// The film mode (?film=found): a short played out by itself — the work done stage by stage by the
// same jobs the finger starts, filmed and cut in the game (what is recorded off the screen is the
// short). A script is a generator: it does a thing, then yields what to wait for (d.sec(2),
// d.job(), d.until(f)). Its time is the film's (real seconds); the work runs `speed` times faster.
//
// The camera: shots — a cut (d.cut), a move (d.move), a shot that follows a moving thing
// (d.follow); every shot keeps moving (drift: a turn, push: a dolly in or out), a zoom punch
// (d.punch), a shake on a blow (d.shake), the cut's transition (flash, whip, blur, zoom).
// The words: a step bar along the top, titles word by word, a sub line sliding in, big words in
// the middle (d.kick), counters (d.count), pins on things (d.pin). All of it on the film's clock:
// rendered frame by frame a frame takes longer than a CSS animation.
// THE FIRST RULE (the owner, 2026-11-10) — «нарастание», growth: every process is shown growing. The first piece
// very close at its real pace (started where a builder starts: from the corner); the camera a little further —
// the row to the next corner, sped up; further still — whole parts appear at once, one after another; then from
// another angle whole layers at once. Never the whole thing at one pace from one distance. d.grow(steps) plays
// it and logs it (d.grows); the model film was film/plinthFilm.js (in git before build 308).
// THE SECOND RULE (the owner, 2026-11-10): a film shows the game's own work — what the finger starts and the game
// animates (a brick set on its mortar, the mallet, the mortar pressed out, the trowel cutting it off; and so for
// forms, insulation, facades, roofs…). The close step and the sped-up step of a growth run the same jobs (a step's
// `until`), faster by d.speed; only the far steps («at once») may add things as they are.
// THE THIRD RULE (the owner, 2026-11-10): sometimes (not by default) a near-level camera with the horizon and the view in
// frame — mostly early on, while the building is low; higher wherever the work would hide or the building has grown tall
// (low(), over() below). THE FOURTH (2026-11-11): the film wears the game's face — the round tool button at the bottom and
// the rows of chips at the top, as in the quiet mode (d.hud, d.hudPick): it is seen to be a game all the way, at no cost of
// time; no finger in the frame (seen now and then it reads as a glitch), no stop to choose a material. And a scene never starts on an empty place: its first frame holds what was just done, the
// work goes on from it (a growth step's `follow`: the camera goes with the work).
const clamp01 = (u) => Math.max(0, Math.min(1, u));
const ease = (u) => u * u * (3 - 2 * u);
const easeOut = (u) => 1 - (1 - u) ** 3;
const back = (u) => { const c = 1.9; return 1 + (c + 1) * (u - 1) ** 3 + c * (u - 1) ** 2; };   // (overshoots, settles)
const _v = new THREE.Vector3();
// a view from a point at a point: the rig's target, yaw, pitch, distance
export const look = (eye, at) => { const v = eye.clone().sub(at), dist = v.length(); return { target: at.clone(), yaw: Math.atan2(v.x, v.z), pitch: Math.asin(v.y / dist), dist }; };

// rule 3 (the owner, 2026-11-10): now and then — not as a rule — the camera near level, the horizon and the place (mountains,
// the sea) in frame: mostly in the early stages, while what is built is low (a tall building shot from low down is not
// striking); never where it would lose the work behind a form's side, a wall, a pit's edge — there it is raised to see it.
// low: a view of `at` from `eye` up over it, `dist` away; over: the same raised to look `down` deep behind a rim `away` off
export const low = (at, yaw, dist, eye) => ({ target: at.clone(), yaw, pitch: Math.max(0.08, Math.asin(Math.min(0.95, eye / dist))), dist });
export const over = (at, yaw, dist, eye, down, away) => { const v = low(at, yaw, dist, eye); v.pitch = Math.max(v.pitch, Math.min(1.35, Math.atan2(down, Math.max(1e-6, away)) + 0.12)); return v; };

export class Director {
  constructor(app, script, offline = false) {
    this.estimate = script.seconds || 40;   // (s of film: the shooting's progress)
    this.script = script;
    this.app = app; this.t = 0; this.dt = 0; this.speed = 1; this.done = false;
    this.w = null; this.shot = null; this.tasks = new Set(); this.items = []; this.fx = [];
    this.stepAt = 0; this.stepT = 0; this.fin = null;
    // (the grammar: the longest shots, the hand-held sway, the transitions used in the stage, the shots' log)
    this.maxShot = 4.5; this.maxFollow = 6; this.hand = 1; this._fxN = 0; this._fxAt = -9; this.log = [];
    const el = (this.el = document.createElement('div'));
    el.id = 'film';
    el.innerHTML = '<div class="f-money" hidden><small>BUDGET</small><b></b></div><div class="f-bar"></div><div class="f-heads"></div><div class="f-pins"></div><div class="f-flash"></div><div class="f-end"><img src="assets/brand/logo-stack-light.png" alt=""><span></span></div>';
    document.body.appendChild(el);
    document.body.classList.add('filming');
    this.$ = (c) => el.querySelector(c);
    this.canvas = document.getElementById('view');
    this.gen = script(this, app);
    this._advance();   // (the first view is set up behind the start screen)
    // (on the phone: a tap starts it — time to start the screen recording, and the sound may only
    // start from a touch; at the end a tap goes back to the game)
    this.gate = !offline;
    if (this.gate) {
      const g = document.createElement('div');
      g.className = 'f-gate';
      // (two ways: shot by the game frame by frame into an mp4 — smooth whatever the phone; or played
      // live for the phone's screen recording)
      const rec = typeof VideoEncoder === 'function' && typeof VideoFrame === 'function' && typeof OfflineAudioContext === 'function';
      g.innerHTML = (rec ? `<b>Ролик</b><button class="f-rec">🎬 Снять видео</button><span>Игра снимет ролик сама, кадр за кадром: плавно, ${(script.size || [1080, 1920]).join('×')}, 60 кадров/с, со звуком. Займёт несколько минут.</span><button class="f-live">▶ Смотреть вживую</button><span>Для записи экрана: сначала включите её.</span>`
        : '<b>Нажмите, чтобы начать</b><span>Сначала включите запись экрана.<br>Ролик снимается сам — ваш участок не тронется.</span>');
      el.appendChild(g);
      el.style.pointerEvents = 'auto';
      // (the film's own sounds fetched first, at the tap: one first heard half a minute in — the poker — was still on its way)
      const go = () => { this.gate = false; g.remove(); el.style.pointerEvents = 'none'; setTimeout(() => { for (const n of script.sounds || []) app.sfx?._load?.(n); }, 0); };
      if (rec) {
        g.querySelector('.f-live').addEventListener('click', () => { if (this.gate) { go(); app.sfx?.unlock?.(); } });
        g.querySelector('.f-rec').addEventListener('click', () => { if (this.gate) { go(); this.record(); } });
      } else el.addEventListener('pointerdown', () => { if (this.gate) { go(); app.sfx?.unlock?.(); } });
    }
  }
  _advance() {
    let guard = 0;
    while (!this.done && (!this.w || this.w()) && guard++ < 50) {
      const n = this.gen.next();
      if (n.done) { this.done = true; this.w = null; break; }
      this.w = n.value || null;
    }
  }
  leave() { location.href = location.pathname; }
  // the film shot frame by frame into an mp4 (film/recorder.js), the screens round it
  async record(o = {}) {
    this.app.filmOffline = true;   // (held before the recorder is fetched: the frame loop would step the film on meanwhile)
    const { recordFilm, recordUi } = await import('./recorder.js');
    const ui = recordUi(this.app);
    this.byeArmed = true;   // (the end screen's buttons lead back, not a tap anywhere)
    try { ui.done(await recordFilm(this.app, { onProgress: ui.set, ...o })); } catch (e) { ui.fail(e); }
  }
  // a named moment of the film (the renderer moves the «hook» … «hookEnd» part to the front)
  mark(name) { this.marks = this.marks || {}; this.marks[name] = this.t; }
  // the words cleared at once (a clean shot)
  clear() { for (const it of this.items) it.t1 = -1; this.fin = null; this.stepAt = 0; this.$('.f-money').hidden = true; }

  // ---- what the script waits for ---------------------------------------------------------------
  sec(s) { const t1 = this.t + s; return () => this.t >= t1; }
  job() { return () => !this.app.busy(); }
  // the work done — and the shot on the screen long enough to be seen (min seconds)
  held(min = 1.3) { return () => !this.app.busy() && (!this.shot || this.t - (this.shot.tA ?? this.shot.t0) >= min); }
  until(f) { return f; }
  // a jump in time (the time-lapse of one spot): the work run s seconds ahead between two frames, not drawn —
  // the next frame is the same angle with the work moved on (a hard cut); the shot's clock goes on from it
  jump(s, dt = 1 / 15) { if (s > 0) this.app.simulate(s, dt); this.jumps = (this.jumps || 0) + 1; this.log.push({ n: this.shotN || 0, t0: this.t, kind: 'jump', s }); }
  // a jump till f() (the work at a point): at most max seconds of it
  jumpTo(f, max = 600, dt = 1 / 15) { let t = 0; while (!f() && t < max) { this.app.simulate(0.5, dt); t += 0.5; } this.jumps = (this.jumps || 0) + 1; this.log.push({ n: this.shotN || 0, t0: this.t, kind: 'jump', s: t }); }
  // (something done every frame while the script goes on: f(dt of the work) → true when it is over)
  each(f) { this.tasks.add(f); return f; }
  // the work's speed eased to v in dur seconds (a speed ramp)
  ramp(v, dur = 0.4) { const v0 = this.speed, t0 = this.t; this.each(() => { const u = clamp01((this.t - t0) / dur); this.speed = v0 + (v - v0) * ease(u); return u >= 1; }); }

  // ---- the camera ---------------------------------------------------------------------------------
  // a view: { target (Vector3), yaw, pitch, dist }; o: { drift (rad/s), push (share of the
  // distance a second, + in), fx (the cut: 'flash' | 'whip' | 'blur' | 'zoom'), dur (a move) }
  _now() { const s = this.app.rig.state(); return { target: new THREE.Vector3().fromArray(s.target), yaw: s.yaw, pitch: s.pitch, dist: s.dist }; }
  _full(v, from) { return { target: (v.target || from.target).clone(), yaw: v.yaw ?? from.yaw, pitch: v.pitch ?? from.pitch, dist: v.dist ?? from.dist }; }
  cut(v, o = {}) {
    const g = this._full(v, this._now());
    this._shot({ from: g, goal: g, t0: this.t, dur: 1e-3, drift: o.drift ?? 0.05, push: o.push ?? 0.04, k: 1, hand: o.hand ?? 1, kind: 'cut' });
    if (o.fx) this.trans(o.fx);
  }
  move(v, dur = 1.2, o = {}) {
    const from = this.shot ? this._eval(this.shot) : this._now(), goal = this._full(v, from);
    goal.yaw = from.yaw + Math.atan2(Math.sin(goal.yaw - from.yaw), Math.cos(goal.yaw - from.yaw));   // (the short way round)
    this._shot({ from, goal, t0: this.t, dur: Math.max(1e-3, dur), drift: o.drift ?? 0.03, push: o.push ?? 0, k: 1, hand: o.hand ?? 0.6, kind: 'move' });
    if (o.fx) this.trans(o.fx);
  }
  // a flight along a path: keys [[eye, at], …] (points in the plot) — the camera through the eyes,
  // looking at the ats, both on smooth curves, in dur seconds (o.ease: start and stop gently)
  fly(keys, dur, o = {}) {
    const eyes = new THREE.CatmullRomCurve3(keys.map((k) => k[0].clone())), ats = new THREE.CatmullRomCurve3(keys.map((k) => k[1].clone()));
    this._shot({ eyes, ats, t0: this.t, dur, k: 1, drift: 0, push: 0, ease: o.ease ?? 'start', hand: o.hand ?? 0.2, kind: 'fly' });
    if (o.fx) this.trans(o.fx);
  }
  // follow f() (a point in the plot) from a view's yaw / pitch / dist; lag: how slowly it keeps up
  follow(f, v, o = {}) {
    const p = f() || this._now().target, g = { target: p.clone(), yaw: v.yaw, pitch: v.pitch, dist: v.dist };
    this._shot({ from: g, goal: g, t0: this.t, dur: 1e-3, drift: o.drift ?? 0.06, push: o.push ?? 0.03, k: 1, f, lag: o.lag ?? 6, at: p.clone(), hand: o.hand ?? 0.8, kind: 'follow' });
    if (o.fx) this.trans(o.fx);
  }
  // a zoom punch: the distance × k, quickly, overshooting a little (it stays till the next shot)
  punch(k = 0.75, dur = 0.3) { const s = this.shot; if (!s) return; const k0 = s.k, t0 = this.t; this.each(() => { const u = clamp01((this.t - t0) / dur); if (this.shot === s) s.k = k0 + (k - k0) * back(u); return u >= 1; }); }
  shake(a = 0.012, dur = 0.35) { this.fx.push({ kind: 'shake', a, t0: this.t, t1: this.t + dur }); }
  // the cut's transition (rule 9: one into a stage or over a jump in time; within it hard cuts —
  // force: one all the same)
  trans(kind, force = false) {
    const d = { flash: 0.22, blur: 0.25, zoom: 0.28, whip: 0.24 }[kind];
    if (!d) return;
    if (!force && this.stepAt && this._fxN >= 1) { if (this.shot) this.shot.hard = true; return; }
    this._fxN++; this._fxAt = this.t;
    this.fx.push({ kind, t0: this.t, t1: this.t + d, dir: Math.random() < 0.5 ? -1 : 1 });
    if (this.shot) this.shot.fx = kind;
  }
  _shot(s) {
    s.n = (this.shotN = (this.shotN || 0) + 1); this.shot = s;
    this.log.push({ n: s.n, t0: this.t, kind: s.kind, auto: !!s.auto, step: this.stepAt, pitch: s.goal?.pitch ?? null });
  }
  // rule 2: a shot held too long — a new angle of the same thing (a hard cut), the beat goes on
  _tempo() {
    const s = this.shot;
    if (!s || s.eyes || this.fin != null || this.lock) return;
    const cap = s.f ? this.maxFollow : this.maxShot;
    if (this.t - s.t0 < cap) return;
    const v = this._eval(s), side = (s.n % 2 ? 1 : -1);
    const g = { target: v.target, yaw: v.yaw + side * (0.65 + 0.25 * Math.random()), pitch: v.pitch > 0.9 ? Math.max(0.3, v.pitch - 0.75) : Math.min(1.35, v.pitch + 0.45), dist: v.dist * (v.pitch > 0.9 ? 0.75 : 1.2) };
    const n = { ...s, from: g, goal: g, t0: this.t, k: 1, auto: true, tA: s.tA ?? s.t0, at: s.at?.clone(), vel: s.vel?.clone() };
    this._shot(n);
  }

  // ---- «нарастание» — growth (the owner's first rule of shooting, 2026-11-10: every process is shot so) --------
  // the first piece very close, at its real pace; the camera a little further — the row of them, sped up;
  // further still — whole parts at once; then from another angle whole layers at once. steps: [{ view (none:
  // the same shot goes on), n (pieces done in it), dur (s the work is played over; 0 — at once, after `lead`),
  // act(u) (the work, 0 … 1) or until(t) (the game's own jobs run: → true when done), hold (s after it), turn (another angle: the distance may start again) }] — each
  // (follow: f() → the point the camera goes with, from the view's angle) step no nearer than the one before (but a turn) and more pieces a second than it (d.grows: checked by tests)
  *grow(steps) {
    this.grows = this.grows || [];
    for (const s of steps) {
      if (s.view && s.follow) this.follow(s.follow, s.view, { drift: s.drift ?? 0.02, push: 0, lag: s.lag ?? 3, hand: s.hand ?? 0.5 });   // (the camera goes with the work, from what is done already)
      else if (s.view) this.cut(s.view, { drift: s.drift ?? 0.03, push: s.push ?? 0.02, hand: s.hand ?? 0.5 });
      const t0 = this.t, dist = s.view?.dist ?? this.grows.at(-1)?.dist ?? 0;
      if (s.until) yield this.until(() => s.until(this.t - t0));
      else if (s.dur > 0) yield this.until(() => { const u = clamp01((this.t - t0) / s.dur); s.act?.(u); return u >= 1; });
      else { if ((s.lead ?? 0.25) > 0) yield this.sec(s.lead ?? 0.25); s.act?.(1); this.punch(s.punch ?? 0.97, 0.3); }
      yield this.sec(s.hold ?? 0.5);
      this.grows.push({ n: s.n || 1, s: +(this.t - t0).toFixed(2), dist, pitch: +(this.shot?.goal?.pitch ?? 0).toFixed(3), turn: !!s.turn, shot: this.shotN });
    }
  }

  // ---- the beats (the grammar's rules 3–5) -------------------------------------------------------------
  // setup → action → payoff on a piece of work: at (a point or f() → point, followed), kind
  // 'detail' (small work, close) | 'repeat' (the same again and again: faster) | 'structure' (a big
  // thing: wide and low) | 'impact' (one blow); o: { dist, yaw, done (f → true: the work done;
  // default: no job going), lens [setup, action a shot, payoff] s, speed [setup, action], fx (into the beat) }
  *beat(at, kind = 'detail', o = {}) {
    const K = BEATS[kind] || BEATS.detail, P = typeof at === 'function' ? at : () => at;
    const dist = o.dist ?? K.dist, yaw = o.yaw ?? this._now().yaw, lens = o.lens ?? K.lens, sp = o.speed ?? K.speed;
    const done = o.done ?? (() => !this.app.busy()), top = { yaw, pitch: K.top, dist: dist * 1.25 };
    // (o.top: the setup's own view {target, yaw, pitch, dist}; o.act(side): the action's own views — a
    // bowl, a deck: the side-on view from where the camera can stand)
    const above = (fx) => (o.top ? this.cut(o.top, { drift: 0.05, push: 0.04, hand: 0.6, fx }) : this.follow(P, top, { drift: 0.06, push: 0.05, lag: 3, hand: 0.6, fx }));
    // setup: from above, what is to be done
    this.ramp(sp[0], 0.3);
    above(o.fx);
    yield this.sec(lens[0]);
    // action: low and close from the side — one angle a shot, the other side when it goes on
    this.ramp(sp[1], 0.3);
    let side = 1;
    while (!done()) {
      if (o.act) this.cut(o.act(side), { drift: 0.04 * side, push: 0.05 });
      else this.follow(P, { yaw: yaw + side * K.turn, pitch: K.low, dist: dist * 0.8 }, { drift: 0.05 * side, push: 0.04, lag: K.lag });
      const t1 = this.t + lens[1];
      yield this.until(() => done() || this.t >= t1);
      side = -side;
    }
    // payoff: the match cut — the first framing again, in real time, a little punch in
    this.ramp(1, 0.25);
    above();
    this.punch(0.9, 0.7);
    yield this.sec(lens[2]);
  }
  // rule 10: the reveal — round the finished thing, pulling back and rising: c (its middle), r (how far,
  // in the plot's units), dur s; o: { yaw0 (where it starts), arc (rad round), y0, y1 (heights) }
  reveal(c, r, dur = 5, o = {}) {
    const yaw0 = o.yaw0 ?? this._now().yaw, arc = o.arc ?? 1.9, y0 = o.y0 ?? r * 0.25, y1 = o.y1 ?? r * 0.75, keys = [];
    for (let i = 0; i <= 4; i++) {
      const u = i / 4, a = yaw0 + arc * u, R = r * (0.65 + 0.6 * u);
      keys.push([new THREE.Vector3(c.x + Math.sin(a) * R, c.y + y0 + (y1 - y0) * u, c.z + Math.cos(a) * R), c.clone()]);
    }
    this.fly(keys, dur, { ease: 'linear', fx: o.fx, hand: 0.15 });
  }
  _eval(s) {
    if (s.eyes) {
      // (a flight starts gently but never stops: at its end it goes on along its way, slowing over
      // a second or so — a camera that halts before a cut reads as the picture hanging)
      const age = this.t - s.t0, u0 = clamp01(age / s.dur), u = s.ease === 'linear' ? u0 : u0 * u0 * (2 - u0);
      const eye = s.eyes.getPointAt(u), at = s.ats.getPointAt(u);
      if (age > s.dur) {
        const tau = 1.1, k = tau * (1 - Math.exp(-(age - s.dur) / tau)) / s.dur;
        eye.addScaledVector(s.eyes.getTangentAt(1), s.eyes.getLength() * k);
        at.addScaledVector(s.ats.getTangentAt(1), s.ats.getLength() * k);
      }
      const v = look(eye, at);
      v.dist *= s.k;
      return v;
    }
    const u = ease(clamp01((this.t - s.t0) / s.dur)), f = s.from, g = s.goal, age = this.t - s.t0;
    let target;
    if (s.f) {
      // (a spring, critically damped: the aim keeps up without a jerk when the thing followed jumps — a
      // hand going to the next stone)
      const p = s.f(), w = s.lag, dt = Math.min(this.dt, 0.05);
      s.vel = s.vel || new THREE.Vector3();
      if (p && dt > 0) { _v.copy(p).sub(s.at).multiplyScalar(w * w).addScaledVector(s.vel, -2 * w); s.vel.addScaledVector(_v, dt); s.at.addScaledVector(s.vel, dt); }
      target = s.at.clone();
    }
    else target = f.target.clone().lerp(g.target, u);
    return { target, yaw: f.yaw + (g.yaw - f.yaw) * u + s.drift * age, pitch: f.pitch + (g.pitch - f.pitch) * u, dist: (f.dist + (g.dist - f.dist) * u) * Math.max(0.3, 1 - s.push * age) * s.k };
  }
  // a shot whose camera is the game's own (the excavator's cab: the machine tool sets it each step, the eye on the driver's neck)
  gameView() { const g = this._now(); this._shot({ from: g, goal: g, t0: this.t, dur: 1e-3, drift: 0, push: 0, k: 1, hand: 0, kind: 'game' }); this.gameCam = true; }
  _camera() {
    if (!this.shot) return;
    if (this.gameCam && this.shot.kind === 'game') { this.look = { blur: 0, scale: 1, white: 0 }; this.canvas.style.filter = ''; this.canvas.style.transform = ''; this.$('.f-flash').style.opacity = 0; return; }
    this.gameCam = false;
    const v = this._eval(this.shot);
    let blur = 0, scale = 1, white = 0;
    for (const e of [...this.fx]) {
      if (this.t > e.t1) { this.fx.splice(this.fx.indexOf(e), 1); continue; }
      const u = clamp01((this.t - e.t0) / (e.t1 - e.t0));
      if (e.kind === 'shake') { const a = e.a * (1 - u), t = this.t * 17; v.yaw += a * Math.sin(t) * 1.4; v.pitch += a * Math.sin(t * 1.37 + 1); v.target.y += a * v.dist * 0.4 * Math.sin(t * 0.91 + 2); }
      if (e.kind === 'flash') white = Math.max(white, (1 - u) ** 2 * 0.6);
      if (e.kind === 'blur') blur = Math.max(blur, 6 * (1 - u));
      if (e.kind === 'zoom') { scale = 1 + 0.16 * (1 - easeOut(u)); blur = Math.max(blur, 3 * (1 - u) ** 2); }
      if (e.kind === 'whip') { v.yaw += e.dir * 0.3 * (1 - easeOut(u)); blur = Math.max(blur, 7 * (1 - u) ** 2); }
    }
    // (rule 8: hand-held — a slow sway, two sines a way that never meet: breathing, not shaking)
    const h = this.hand * (this.shot.hand ?? 1);
    if (h > 0) {
      const t = this.t;
      v.yaw += h * 0.0045 * (Math.sin(t * 1.13 + 0.3) + 0.6 * Math.sin(t * 2.71 + 1.3));
      v.pitch += h * 0.0032 * (Math.sin(t * 0.93 + 0.4) + 0.5 * Math.sin(t * 2.31 + 2.1));
    }
    this.app.rig.setState({ target: v.target.toArray(), yaw: v.yaw, pitch: v.pitch, dist: v.dist }, true);
    this.app.focusPoint = this.shot.f ? this.shot.at : null;
    this.look = { blur, scale, white };   // (film/recorder.js paints them into the video)
    this.canvas.style.filter = blur > 0.2 ? `blur(${blur.toFixed(1)}px)` : '';
    this.canvas.style.transform = scale > 1.001 ? `scale(${scale.toFixed(4)})` : '';
    this.$('.f-flash').style.opacity = white.toFixed(3);
  }

  // ---- the words over the picture ------------------------------------------------------------------
  _item(el, parent, t1, anim) { parent.appendChild(el); const it = { el, t0: this.t, t1, anim }; this.items.push(it); return it; }
  // the bar of the steps along the top (n of them)
  bar(n) { this.$('.f-bar').innerHTML = '<i></i>'.repeat(n); }
  // a stage's title: the step's chip pops, the words come up one by one, the sub line slides in
  title(main, sub = '', step = 0) {
    for (const it of this.items) if (it.head && it.out == null) { it.out = this.t; it.t1 = this.t + 0.22; }
    if (step) { this.stepAt = step; this.stepT = this.t; this.stepName = main; this._fxN = this.t - this._fxAt < 0.15 ? 1 : 0; }
    if (!main) return;
    const h = document.createElement('div');
    h.className = 'f-head';
    h.innerHTML = (step ? `<div class="f-step">STEP ${step}</div>` : '') + '<div class="f-title"></div><div class="f-sub"></div>';
    const T = h.querySelector('.f-title');
    for (const w of main.split(' ')) { const s = document.createElement('span'); s.textContent = w; T.appendChild(s); T.appendChild(document.createTextNode(' ')); }
    h.querySelector('.f-sub').textContent = sub;
    const wait = this.items.some((q) => q.head && q.out != null && q.t1 > this.t) ? 0.24 : 0;
    const it = this._item(h, this.$('.f-heads'), Infinity, (el, age0, it) => {
      const age = age0 - wait;
      el.style.visibility = age < 0 ? 'hidden' : '';
      const out = it.out != null ? clamp01((this.t - it.out) / 0.22) : 0;
      el.style.opacity = (1 - out).toFixed(3);
      el.style.transform = `translateY(${(-30 * easeOut(out)).toFixed(1)}px)`;
      const chip = el.querySelector('.f-step');
      if (chip) { const u = clamp01(age / 0.3); chip.style.transform = `scale(${(0.3 + 0.7 * back(u)).toFixed(3)})`; chip.style.opacity = clamp01(age / 0.12).toFixed(3); }
      el.querySelectorAll('.f-title span').forEach((s, i) => { const u = clamp01((age - 0.08 - i * 0.07) / 0.28); s.style.opacity = clamp01(u * 2.5).toFixed(3); s.style.transform = `translateY(${((1 - easeOut(u)) * 60).toFixed(1)}%) scale(${(1.25 - 0.25 * back(u)).toFixed(3)})`; });
      const sb = el.querySelector('.f-sub'), u2 = clamp01((age - 0.35) / 0.35);
      sb.style.opacity = u2.toFixed(3); sb.style.transform = `translateX(${((1 - easeOut(u2)) * -40).toFixed(1)}px)`;
    });
    it.head = true;
  }
  // a big word in the middle: punched in, shaken, gone («7 DAYS LATER»)
  kick(text, dur = 1.1, cls = '') {
    this._fxN = 0;   // (a jump in time: a transition over it is the grammar's)
    const e = document.createElement('div');
    e.className = 'f-kick ' + cls; e.textContent = text;
    this._item(e, this.el, this.t + dur, (el, age, it) => {
      const life = it.t1 - it.t0, u = clamp01(age / 0.25), out = clamp01((age - life + 0.2) / 0.2);
      const sh = age < 0.35 ? Math.sin(age * 90) * 6 * (1 - age / 0.35) : 0;
      el.style.opacity = (Math.min(u * 3, 1) * (1 - out)).toFixed(3);
      el.style.transform = `translate(-50%, -50%) translateX(${sh.toFixed(1)}px) scale(${(1.8 - 0.8 * back(u) + out * 0.3).toFixed(3)})`;
    });
  }
  // a counter that runs up: «92 m³» (under the title, in the middle of the frame)
  count(label, to, unit = '', dur = 1.2, from = 0, life = 2.2, dec = 0) {
    const e = document.createElement('div');
    e.className = 'f-count'; e.innerHTML = '<small></small><b></b>';
    e.querySelector('small').textContent = label;
    const b = e.querySelector('b');
    this._item(e, this.el, this.t + life, (el, age, it) => {
      const u = clamp01(age / dur), out = clamp01((age - (it.t1 - it.t0) + 0.25) / 0.25), p = clamp01(age / 0.3);
      b.textContent = (from + (to - from) * easeOut(u)).toFixed(dec).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + unit;
      el.style.opacity = (p * (1 - out)).toFixed(3);
      el.style.transform = `translate(-50%, 0) scale(${(0.6 + 0.4 * back(p)).toFixed(3)}) translateY(${(out * 20).toFixed(1)}px)`;
    });
  }
  // a pin on a thing in the plot (a point, or a function giving one): the dot pops, the line
  // grows, the name slides out
  pin(text, p, dur = 2.2, side = 1) {
    const e = document.createElement('div');
    e.className = 'f-pin';
    e.innerHTML = '<i></i><b></b><span></span>';
    e.querySelector('span').textContent = text;
    const pos = typeof p === 'function' ? p : p.clone();
    this._item(e, this.$('.f-pins'), this.t + dur, (el, age, it) => {
      _v.copy(typeof pos === 'function' ? pos() : pos).project(this.app.camera);
      const W = window.innerWidth, H = window.innerHeight, vis = _v.z < 1 && Math.abs(_v.x) < 1.15 && Math.abs(_v.y) < 1.15;
      el.style.display = vis ? '' : 'none';
      const px = (_v.x + 1) / 2 * W;
      el.style.transform = `translate(${px.toFixed(1)}px, ${((1 - _v.y) / 2 * H).toFixed(1)}px)`;
      // (the name on the side with room for it)
      const left = side < 0 ? px - el.querySelector('span').offsetWidth > W * 0.04 : px + el.querySelector('span').offsetWidth > W * 0.96;
      el.classList.toggle('left', left);
      const out = clamp01((age - (it.t1 - it.t0) + 0.25) / 0.25);
      el.style.opacity = (1 - out).toFixed(3);
      el.querySelector('i').style.transform = `scale(${back(clamp01(age / 0.25)).toFixed(3)})`;
      el.querySelector('b').style.transform = `scaleY(${easeOut(clamp01((age - 0.12) / 0.25)).toFixed(3)})`;
      const u = clamp01((age - 0.3) / 0.3), s = el.querySelector('span');
      s.style.opacity = u.toFixed(3); s.style.transform = `translateX(${((1 - easeOut(u)) * (left ? 24 : -24)).toFixed(1)}px)`;
    });
  }
  // the game's budget (budget.js) shown the film's way: the money in the corner running down,
  // each bill a «−$…» flying up from the work (with the till's sound)
  money(on) { this.$('.f-money').hidden = !on; this.cash = this.app.budget.money; }
  // the budget goes down stage by stage (the owner: «вычитание из бюджета после каждого этапа» — «доски − … $»): while a
  // stage is on, what its work costs is only added up — no pop-ups, the sum on the screen stands; at its end stageBill
  // names it, shows what it cost, rings the till, and the sum drops by that
  byStages(on = true) { this.byStage = !!on; this._billFrom = this._billShown = this.app.budget.money; this.stageBillsLog = []; }
  // fixed: the sum taken when the stage's work ended (a film shows its bill a little later, over the next work — what that work
  // costs by then goes into the next bill, not this one)
  stageBill(label, fixed = null) {
    const now = this.app.budget.money, usd = Math.round(fixed ?? ((this._billFrom ?? now) - now));
    this._billFrom = fixed != null ? (this._billFrom ?? now) - fixed : now; this._billShown = this._billFrom;
    if (usd <= 0) return 0;
    this.stageBillsLog?.push({ label, usd });
    for (const q of this.items) if (q.stage) q.t1 = -1;
    const e = document.createElement('div'); e.className = 'f-stage';
    e.innerHTML = '<small></small><b></b>'; e.firstChild.textContent = label; e.lastChild.textContent = `−$${usd.toLocaleString('en-US')}`;
    const it = this._item(e, this.el, this.t + 1.9, (el, age) => {
      const p = clamp01(age / 0.22);
      el.style.opacity = (Math.min(1, p * 2) * (1 - clamp01((age - 1.5) / 0.4))).toFixed(3);
      el.style.transform = `translate(-50%, -50%) scale(${(0.6 + 0.4 * back(p)).toFixed(3)})`;
    });
    it.stage = true; this.moneyKick = this.t;
    this.app.sfx?.play?.('till', { vol: 1 });   // (the till's bell: «cha-ching» — what a spend sounds like)
    return usd;
  }
  bill(usd, at) {
    (this.bills = this.bills || []).push({ step: this.stepName || 'SETTING OUT', usd });
    if (this.byStage) return;   // (shown with its stage's bill)
    // (bills that come together — the forms and the bars of one go — shown as one sum)
    const last = this.items.find((q) => q.bill && this.t - q.t0 < 0.9);
    if (last) { last.usd += usd; last.el.textContent = `−$${Math.round(last.usd).toLocaleString('en-US')}`; last.t0 = this.t; last.t1 = this.t + 1.6; this.moneyKick = this.t; return; }
    const e = document.createElement('div');
    e.className = 'f-bill'; e.textContent = `−$${Math.round(usd).toLocaleString('en-US')}`;
    // (low in the frame, clear of the titles, the counters and the big words)
    const up = this.items.filter((q) => q.bill && q.t1 > this.t).length;   // (another still up: this one over it)
    e.style.left = '50%'; e.style.top = `${(this.items.some((q) => q.pick) ? 36 : 81) - 7 * up}%`;
    const it = this._item(e, this.el, this.t + 1.6, (el, age) => {
      const u = clamp01(age / 1.6), p = clamp01(age / 0.18);
      el.style.opacity = (Math.min(1, p * 2) * (1 - clamp01((age - 1.1) / 0.5))).toFixed(3);
      el.style.transform = `translate(-50%, -50%) translateY(${(-30 * easeOut(u)).toFixed(1)}px) scale(${(0.5 + 0.5 * back(p)).toFixed(3)})`;
    });
    it.bill = true; it.usd = usd;
    this.moneyKick = this.t;
  }
  // the game's material choice: a card of swatches comes up, the finger goes to one and taps it;
  // list [{ name, img }], pick — the index; → a wait (till the card is gone)
  picker(title, list, pick, dur = 2.2) {
    const e = document.createElement('div');
    e.className = 'f-pick';
    e.innerHTML = `<div class="f-card"><small>${title}</small><div class="f-sw">${list.map((q) => `<div><i style="background-image:url(${q.img})"></i><span>${q.name}</span></div>`).join('')}</div></div><div class="f-finger"></div>`;
    const pk = this._item(e, this.el, this.t + dur, (el, age, it) => {
      const life = it.t1 - it.t0, card = el.querySelector('.f-card'), f = el.querySelector('.f-finger'), cells = el.querySelectorAll('.f-sw > div');
      const inn = clamp01(age / 0.3), out = clamp01((age - life + 0.3) / 0.3);
      card.style.transform = `translateY(${((1 - easeOut(inn)) * 120 + easeOut(out) * 140).toFixed(1)}px)`;
      card.style.opacity = (inn * (1 - out)).toFixed(3);
      // (the finger: in from below right, over the swatch, a tap, the swatch chosen)
      const c = cells[pick], r = c.getBoundingClientRect(), cr = el.getBoundingClientRect();
      const tx = r.left - cr.left + r.width * 0.55, ty = r.top - cr.top + r.height * 0.45;
      const m = easeOut(clamp01((age - 0.35) / 0.6)), tap = clamp01((age - 1.0) / 0.25);
      const x = cr.width * 0.92 + (tx - cr.width * 0.92) * m, y = cr.height * 1.05 + (ty - cr.height * 1.05) * m;
      f.style.opacity = (clamp01((age - 0.3) / 0.15) * (1 - out)).toFixed(3);
      f.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${(1 - 0.25 * Math.sin(Math.PI * tap)).toFixed(3)})`;
      f.style.setProperty('--ring', tap > 0 && tap < 1 ? (tap * 1.6).toFixed(3) : 0);
      cells.forEach((q, i) => q.classList.toggle('on', i === pick && age > 1.12));
    });
    pk.pick = true;
    for (const q of this.items) if (q.bill) q.t1 = Math.min(q.t1, this.t + 0.15);   // (a bill still up goes before the card)
    return this.sec(dur);
  }
  // the bill of the whole job, as a till receipt: it comes up, the stages run down it line by
  // line (what each cost), the total stamped at the bottom; → a wait for dur
  receipt(head, dur = 3.2, foot = '') {
    const by = new Map();
    for (const b of this.bills || []) by.set(b.step, (by.get(b.step) || 0) + b.usd);
    const usd = (v) => '$' + Math.round(v).toLocaleString('en-US'), cap = (w) => w.charAt(0) + w.slice(1).toLowerCase();
    const lines = [...by].map(([k, v]) => `<div class="l"><span>${cap(k)}</span><b>${usd(v)}</b></div>`).join('');
    const total = [...by.values()].reduce((a, v) => a + v, 0);
    const e = document.createElement('div');
    e.className = 'f-rcpt';
    e.innerHTML = `<div class="paper"><img src="assets/brand/logo-line-dark.png" alt=""><small>${head}</small>${lines}<div class="sum"><span>TOTAL</span><b>${usd(total)}</b></div>${foot ? `<small class="foot">${foot}</small>` : ''}</div>`;
    this._item(e, this.el, this.t + dur, (el, age, it) => {
      const life = it.t1 - it.t0, p = el.querySelector('.paper'), ls = el.querySelectorAll('.l'), sm = el.querySelector('.sum');
      const inn = clamp01(age / 0.35), out = clamp01((age - life + 0.25) / 0.25);
      p.style.transform = `translateY(${((1 - back(inn)) * 110 + out * -40).toFixed(1)}%)`;
      el.style.opacity = (1 - out).toFixed(3);
      const step = Math.min(0.13, 1.3 / Math.max(1, ls.length));
      ls.forEach((l, i) => { const u = clamp01((age - 0.35 - i * step) / 0.12); l.style.opacity = u.toFixed(3); l.style.transform = `translateX(${((1 - easeOut(u)) * -16).toFixed(1)}px)`; });
      const ts = 0.45 + ls.length * step, u = clamp01((age - ts) / 0.3);
      sm.style.opacity = clamp01(u * 3).toFixed(3); sm.style.transform = `scale(${(1.8 - 0.8 * back(u)).toFixed(3)}) rotate(${(-4 * (1 - u)).toFixed(2)}deg)`;
      if (u > 0 && !it.thud) { it.thud = true; this.shake(0.006, 0.25); }
    });
    return this.sec(dur);
  }
  end(text) { this.title(''); this.$('.f-end span').textContent = text || ''; this.fin = this.t; }
  _words() {
    for (const it of [...this.items]) {
      if (this.t > it.t1) { it.el.remove(); this.items.splice(this.items.indexOf(it), 1); continue; }
      it.anim(it.el, this.t - it.t0, it);
    }
    // the step bar: the steps done full, the one going on filling
    const bar = this.$('.f-bar'), segs = bar.children;
    for (let i = 0; i < segs.length; i++) segs[i].style.setProperty('--f', i < this.stepAt - 1 ? 1 : i === this.stepAt - 1 ? clamp01((this.t - this.stepT) / 0.5).toFixed(3) : 0);
    bar.style.opacity = this.fin != null ? clamp01(1 - (this.t - this.fin) / 0.3) : this.stepAt ? 1 : 0;
    if (!this.$('.f-money').hidden) {
      const m = this.byStage ? this._billShown : this.app.budget.money;
      this.cash += (m - this.cash) * (1 - Math.exp(-this.dt * 5));
      const b = this.$('.f-money b'), k = this.moneyKick != null ? clamp01((this.t - this.moneyKick) / 0.35) : 1;
      b.textContent = `$${Math.round(this.cash).toLocaleString('en-US')}`;
      this.$('.f-money').style.transform = `scale(${(1 + 0.12 * Math.sin(Math.PI * k)).toFixed(3)})`;
      this.$('.f-money').classList.toggle('hit', k < 1);
      this.$('.f-money').style.opacity = this.fin != null ? clamp01(1 - (this.t - this.fin) / 0.3) : 1;
    }
    this._machine();
    if (this.hudPress) { const P = this.hudPress, u = clamp01((this.t - P.t0) / 0.32), k = 1 - 0.14 * Math.sin(Math.PI * u); P.el.style.transform = u < 1 ? `scale(${k.toFixed(3)})` : ''; const f = this.hudEl?.querySelector('.f-fab'); if (f) f.style.transform = u < 1 ? `scale(${(1 + 0.1 * Math.sin(Math.PI * u)).toFixed(3)})` : ''; if (u >= 1) this.hudPress = null; }
    const e = this.$('.f-end');
    if (this.fin != null) { const u = clamp01((this.t - this.fin) / 0.5); e.style.opacity = u; e.querySelector('img').style.transform = `scale(${(0.7 + 0.3 * back(u)).toFixed(3)})`; } else e.style.opacity = 0;
  }

  // ---- the game's own face over the film (the owner: «с кнопкой внизу и строками вверху, как в тихом режиме») ----
  // always there, small, costs the film no time: rows of chips at the top (what is chosen: the material, the way of
  // working — '*' marks the chosen one) and the round tool button at the bottom. rows: [['Wall', '*Brick'], …]; none: off
  hud(rows, tool, fromGame = false) {
    if (rows && !fromGame) (this.hudTyped = this.hudTyped || []).push(rows.map((r) => r.join(' ')).join(' / '));   // (check-film: the menu must be the game's — menu())
    if (this.hudEl) { this.hudEl.remove(); this.hudEl = null; }
    this.el.classList.toggle('hud', !!rows);
    if (!rows) return;
    const h = (this.hudEl = document.createElement('div')); h.className = 'f-hud';
    const svg = document.querySelector(`#toolrow [data-tool="${tool || this.app.tool}"] svg`);
    let img = '';
    if (svg) { const c = svg.cloneNode(true); for (const [k, v] of [['xmlns', 'http://www.w3.org/2000/svg'], ['fill', 'none'], ['stroke', '#f4efe6'], ['stroke-width', '1.7'], ['stroke-linecap', 'round'], ['stroke-linejoin', 'round']]) c.setAttribute(k, v); img = `<img src="data:image/svg+xml;utf8,${encodeURIComponent(c.outerHTML)}">`; }
    h.innerHTML = rows.map((r) => `<div class="f-row${r.join('').length > 26 ? ' long' : ''}">${r.map((t) => (t[0] === '*' ? `<b class="on">${t.slice(1)}</b>` : `<b>${t}</b>`)).join('')}</div>`).join('') + `<div class="f-fab">${img}</div>`;
    this.el.appendChild(h);
  }
  // the game's own menu in the frame (the owner, 2026-11-17: «слова нужны, но актуальное меню — чтобы совпадало с материалами,
  // которые сейчас в кадре, чтобы было видно, что это игра»): the rows are READ from the game's menu (app.ui.chips()) for the tool
  // and the path of groups given — its labels (in English) and what is chosen there now come from the game's own state (the material,
  // the mode the film set before working), never typed in the film. path: group ids to open ['masonry']; on: a label lit when the
  // game's state has none lit (the pump past the game's own speeds). The last two levels shown; a long row — a window round the
  // chosen chip, as the game's row scrolls to it
  // one: only the last row (a film whose logo the second row would run into)
  menu(path = [], tool = this.app.tool, on = null, one = false) {
    const ui = this.app.ui, rows = [];
    if (!ui?.chips) return this.hud(null);
    const name = (c) => trEn(c.label).trim(), app = this.app, t0 = app.tool;
    app.tool = tool;   // (the menu of that tool, read without switching to it: switching stops what the film's tool is doing)
    try {
      let list = ui.chips();
      for (const id of path) {
        const n = list.find((c) => c.id === id && c.kids); if (!n) break;
        rows.push(list.filter((c) => c.label).map((c) => (c === n ? '*' : '') + name(c)));
        list = typeof n.kids === 'function' ? n.kids() : n.kids;
      }
      const last = list.filter((c) => c.label), lit = last.some((c) => c.on);
      rows.push(last.map((c) => (c.on || (!lit && on && c.label === on) ? '*' : '') + name(c)));
    } finally { app.tool = t0; }
    const fit = (r) => { const k = Math.max(0, r.findIndex((t) => t[0] === '*')); let a = k, b = k + 1, len = r[k].length;
      while (true) { const can = b < r.length && len + r[b].length <= 30 ? b : a > 0 && len + r[a - 1].length <= 30 ? a - 1 : -1; if (can < 0) break; if (can === b) { len += r[b].length; b++; } else { a--; len += r[a].length; } }
      return r.slice(a, b); };
    this.hud(rows.slice(one ? -1 : -2).map(fit), tool, true);
    this.menuRows = rows;   // (for the tests: what the frame shows came from the game)
  }
  // the game's name in the corner all the film long (the owner: «нужно добавить логотип») — small, out of the work's way
  // «to be continued» (the owner, 2026-11-12: every stage short ends with a hint that more comes): a small tag that stays from
  // where it is set to the end — and so, the hook being put first, it is there on both sides of the loop's seam
  next(text = 'TO BE CONTINUED →') {
    if (this.nextEl) this.nextEl.remove();
    const e = (this.nextEl = document.createElement('div')); e.className = 'f-next'; for (const w of text.split(' ')) { if (e.childNodes.length) e.appendChild(document.createTextNode(' ')); if (/^[A-Za-z]/.test(w)) { const i = document.createElement('i'); i.textContent = w[0]; e.appendChild(i); e.appendChild(document.createTextNode(w.slice(1))); } else e.appendChild(document.createTextNode(w)); } this.el.appendChild(e);   // (the brand's way: each word's initial red)
  }
  logo(on = true) {
    if (this.logoEl) { this.logoEl.remove(); this.logoEl = null; }
    if (!on) return;
    const im = (this.logoEl = document.createElement('img')); im.className = 'f-logo'; im.src = 'assets/brand/logo-line-light.png'; im.alt = '';
    this.el.appendChild(im);
  }
  // the game's machine controls in the frame (the owner, 2026-12-08: «видно кнопки и видно что это геймплей») — the two joysticks and the
  // machine's column of buttons, as the game shows them (the recorder draws #film only: the game's own #ui is hidden while filming). The
  // knobs go as the machine's sticks are (machineTool.stick — what the drive step moves it by), the buttons' words are read from the
  // game (ui.machineButtons, in English); press(key) — the button lit with a tap before the cut it makes. on false: off
  machine(on = true) {
    if (this.mEl) { this.mEl.remove(); this.mEl = null; }
    this.el.classList.toggle('mach', !!on);
    if (!on) return;
    const m = (this.mEl = document.createElement('div')); m.className = 'f-mach';
    m.innerHTML = '<div class="f-joy l"><i></i></div><div class="f-joy r"><i></i></div><div class="f-mbtns"></div>';
    this.el.appendChild(m); this._mKey = null;
  }
  press(key) {
    this._machine(true);
    const b = this.mEl?.querySelector(`.f-mbtns [data-k="${key}"]`); if (!b) return;
    this.mPress = { el: b, t0: this.t }; (this.presses = this.presses || []).push([+this.t.toFixed(2), key]);
    this.app.sfx?.play?.('tap', { vol: 0.6 });
  }
  _machine(force = false) {
    const m = this.mEl; if (!m) return;
    const mt = this.app.machineTool, s = mt.stick || { l: [0, 0], r: [0, 0] };
    const knob = (el, [x, y]) => { el.style.transform = `translate(${(x * 66).toFixed(1)}%, ${(y * 66).toFixed(1)}%)`; };   // (as the game's: ±34 px of a 52 px knob)
    const ks = m.querySelectorAll('.f-joy i'); knob(ks[0], s.l); knob(ks[1], s.r);
    const list = mt.driving ? machineButtons(mt) : [], key = list.map((q) => q.label).join('|');
    if (force || key !== this._mKey) {
      this._mKey = key;
      m.querySelector('.f-mbtns').innerHTML = list.map((q) => `<b data-k="${q.key}">${trEn(q.label)}</b>`).join('');
    }
    if (this.mPress) { const P = this.mPress, u = clamp01((this.t - P.t0) / 0.35); const b = m.querySelector(`.f-mbtns [data-k="${P.el.dataset.k}"]`) || P.el; b.classList.toggle('on', u < 1); b.style.transform = u < 1 ? `scale(${(1 - 0.12 * Math.sin(Math.PI * u)).toFixed(3)})` : ''; if (u >= 1) this.mPress = null; }
  }
  // a chip chosen (row, index): it lights up with a short press — the game's hand, without a finger in the frame
  hudPick(row, i) {
    const R = this.hudEl?.children[row]; if (!R || !R.children[i]) return;
    [...R.children].forEach((b, k) => b.classList.toggle('on', k === i));
    this.hudPress = { el: R.children[i], t0: this.t };
    this.app.sfx?.play?.('tap', { vol: 0.5 });
  }

  // time going by on the clock (the concrete sets, the paint dries): `days` days and nights in `dur` s of film — the sun
  // round, the hours spinning, the day counted; each(u, dt) — what goes on meanwhile
  *lapse(days, dur, each) {
    // (the owner: a clock with hands shows the day going round better than digits; the logo on its face, a little see-through)
    const el = document.createElement('div'); el.className = 'f-clock analog';
    const cv = document.createElement('canvas'); cv.width = cv.height = 360; el.appendChild(cv);
    const day = document.createElement('small'); el.appendChild(day); this.el.appendChild(el);
    const logo = new Image(); logo.src = 'assets/brand/logo-line-light.png';
    const g = cv.getContext('2d'), R = 170, C = 180;
    const draw = (h) => {
      g.clearRect(0, 0, 360, 360);
      g.save(); g.translate(C, C);
      g.beginPath(); g.arc(0, 0, R, 0, Math.PI * 2); g.fillStyle = 'rgba(14,14,14,0.62)'; g.fill();
      g.lineWidth = 7; g.strokeStyle = 'rgba(244,241,234,0.92)'; g.stroke();
      for (let i = 0; i < 60; i++) { const a = i / 60 * Math.PI * 2, big = i % 5 === 0, r0 = big ? R - 30 : R - 16; g.beginPath(); g.moveTo(Math.sin(a) * r0, -Math.cos(a) * r0); g.lineTo(Math.sin(a) * (R - 8), -Math.cos(a) * (R - 8)); g.lineWidth = big ? 7 : 2.5; g.strokeStyle = i === 0 ? '#e0392b' : 'rgba(244,241,234,0.9)'; g.stroke(); }
      if (logo.complete && logo.naturalWidth) { const w = 190, hh = w * logo.naturalHeight / logo.naturalWidth; g.globalAlpha = 0.9; g.drawImage(logo, -w / 2, -R * 0.45 - hh / 2, w, hh); g.globalAlpha = 1; }
      const hand = (a, len, wd, col) => { g.save(); g.rotate(a); g.beginPath(); g.moveTo(0, 18); g.lineTo(0, -len); g.lineWidth = wd; g.lineCap = 'round'; g.strokeStyle = col; g.stroke(); g.restore(); };
      hand(((h % 12) / 12) * Math.PI * 2, R * 0.5, 13, '#f4f1ea');
      hand(((h % 1)) * Math.PI * 2, R * 0.78, 7, '#f4f1ea');
      g.beginPath(); g.arc(0, 0, 12, 0, Math.PI * 2); g.fillStyle = '#e0392b'; g.fill();
      g.restore();
    };
    const sky = this.app.sky, h0 = sky.hour ?? 10, t0 = this.t;
    yield this.until(() => {
      const u = clamp01((this.t - t0) / dur), h = h0 + u * days * 24;
      sky.setHour(h); each?.(u);
      draw(h); day.textContent = `${this.dayWord === false ? '' : 'DAY '}${1 + Math.floor((h - 0.001) / 24)}`;   // (dayWord false: the number only — no word on the clock)
      el.style.opacity = Math.min(1, u * 8, (1 - u) * 8 + 0.001).toFixed(3);
      return u >= 1;
    });
    el.remove();
  }

  // ---- a frame: dt — real seconds -------------------------------------------------------------
  update(dt) {
    this.dt = dt;
    if (this.gate) { this._camera(); return; }
    if (this.done && !this.byeArmed) { this.byeArmed = true; this.el.style.pointerEvents = 'auto'; this.el.addEventListener('pointerdown', () => this.leave()); }
    this.t += dt;
    for (const f of [...this.tasks]) if (f(dt * this.speed)) this.tasks.delete(f);
    this._advance();
    this._tempo();
    this._camera();
    this._words();
  }
}
// the beats' shapes: top / low — pitch of the setup and the action; turn — the action's angle off the
// setup's; dist — how close; lag — how slowly it keeps up; lens — s [setup, action a shot, payoff]; speed — [setup, action]
const BEATS = {
  detail: { top: 1.38, low: 0.32, turn: 0.95, dist: 0.3, lag: 2.5, lens: [1.0, 2.6, 1.1], speed: [2.5, 1.6] },
  repeat: { top: 1.3, low: 0.38, turn: 1.1, dist: 0.45, lag: 2.0, lens: [0.9, 2.2, 1.0], speed: [3, 2.6] },
  structure: { top: 1.2, low: 0.18, turn: 0.8, dist: 1.0, lag: 1.5, lens: [1.2, 3.5, 1.4], speed: [2, 1.2] },
  impact: { top: 1.35, low: 0.22, turn: 1.0, dist: 0.4, lag: 4, lens: [0.8, 2.0, 1.2], speed: [2, 1] },
};
