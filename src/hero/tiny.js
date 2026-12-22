// Tiny, the hero of the films: face and body driven by code.
// const t = new Tiny(gltf.scene); t.act('wave'); t.face('happy'); every frame: t.update(dt).
// Bones are in model space (model 1.118 tall, faces +Z, +X is his left). Angles in degrees.
import * as THREE from 'three';

const D = Math.PI / 180;
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// faces: brows up (model units), brow tilt (+ inner ends down = angry, − = sad), lids 0…1; L/R for one-sided looks
export const FACES = {
  neutral:    { up: 0,      tilt: 0,   lid: 0 },
  happy:      { up: 0.006,  tilt: -4,  lid: 0.15 },
  surprised:  { up: 0.016,  tilt: -3,  lid: 0 },
  scared:     { up: 0.014,  tilt: -14, lid: 0 },
  angry:      { up: -0.006, tilt: 18,  lid: 0.3 },
  sad:        { up: 0.004,  tilt: -16, lid: 0.25 },
  suspicious: { upL: 0.012, upR: -0.005, tilt: 6, lidL: 0.1, lidR: 0.5 },
  thinking:   { upL: 0.010, upR: 0, tilt: -4, lid: 0.2 },
  proud:      { up: 0.003,  tilt: 2,   lid: 0.4 },
};

// poses: bone → [x, y, z] degrees added to the rest; hips: lift (y) and lean
const REST = { upperArmL: [0, 0, -38], upperArmR: [0, 0, 38], foreArmL: [0, 0, -8], foreArmR: [0, 0, 8] };
export const POSES = {
  rest: REST,
  armsOut: { upperArmL: [0, -25, -5], upperArmR: [0, 25, 5], foreArmL: [0, -20, 0], foreArmR: [0, 20, 0], chest: [-4, 0, 0], head: [-6, 0, 0] },
  shrug: { shoulderL: [0, 0, 12], shoulderR: [0, 0, -12], upperArmL: [0, -10, -48], upperArmR: [0, 10, 48], foreArmL: [0, -75, 20], foreArmR: [0, 75, -20], head: [0, 0, 10], chest: [0, 0, 0] },
  point: { upperArmR: [0, 75, -40], foreArmR: [0, 8, 0], upperArmL: [0, 0, -42], chest: [0, -12, 0], head: [0, 10, 0] },
  waveUp: { upperArmL: [0, -15, 70], foreArmL: [0, 0, 55], upperArmR: [0, 0, 40], head: [0, 0, -8], chest: [0, 0, -4] },
  waveDown: { upperArmL: [0, -15, 64], foreArmL: [0, 0, 25], upperArmR: [0, 0, 40], head: [0, 0, -8], chest: [0, 0, -4] },
  think: { upperArmR: [0, 55, 22], foreArmR: [0, 95, -40], upperArmL: [0, -45, -30], foreArmL: [0, -70, 0], head: [6, 0, -12], chest: [4, 0, 0] },
  scared: { shoulderL: [0, 0, 14], shoulderR: [0, 0, -14], upperArmL: [0, -60, -10], upperArmR: [0, 60, 10], foreArmL: [0, -60, 30], foreArmR: [0, 60, -30],
    spine: [-8, 0, 0], chest: [-6, 0, 0], head: [-10, 0, 0], hips: [0, -0.015, 0] },
  crouch: { thighL: [-45, 0, 0], thighR: [-45, 0, 0], shinL: [80, 0, 0], shinR: [80, 0, 0], footL: [-35, 0, 0], footR: [-35, 0, 0], spine: [14, 0, 0],
    upperArmL: [30, 0, -45], upperArmR: [30, 0, 45], hips: [0, -0.06, 0] },
  joy: { upperArmL: [0, -10, 80], upperArmR: [0, 10, -80], foreArmL: [0, 0, 20], foreArmR: [0, 0, -20], head: [-12, 0, 0], chest: [-6, 0, 0],
    thighL: [-10, 0, 0], shinL: [25, 0, 0], thighR: [5, 0, 0], shinR: [15, 0, 0], footL: [20, 0, 0], footR: [20, 0, 0] },
  nodDown: { head: [14, 0, 0] },
  noL: { head: [0, 22, 0] }, noR: { head: [0, -22, 0] },
};

// actions: a list of [time s, pose, face?]; the last key holds, then the hero goes back to idle
export const ACTIONS = {
  wave: [[0, 'rest'], [0.35, 'waveUp', 'happy'], [0.6, 'waveDown'], [0.85, 'waveUp'], [1.1, 'waveDown'], [1.35, 'waveUp'], [1.9, 'rest', 'neutral']],
  armsOut: [[0, 'rest'], [0.45, 'armsOut', 'proud'], [1.8, 'armsOut'], [2.3, 'rest', 'neutral']],
  shrug: [[0, 'rest'], [0.35, 'shrug', 'surprised'], [1.4, 'shrug'], [1.8, 'rest', 'neutral']],
  point: [[0, 'rest'], [0.4, 'point', 'happy'], [1.8, 'point'], [2.2, 'rest', 'neutral']],
  think: [[0, 'rest'], [0.6, 'think', 'thinking'], [2.4, 'think'], [3.0, 'rest', 'neutral']],
  scared: [[0, 'rest'], [0.15, 'scared', 'scared'], [1.6, 'scared'], [2.2, 'rest', 'neutral']],
  joy: [[0, 'rest'], [0.3, 'crouch', 'happy'], [0.5, 'joy'], [0.9, 'joy'], [1.15, 'crouch'], [1.6, 'rest', 'happy']],
  nod: [[0, 'rest'], [0.2, 'nodDown'], [0.4, 'rest'], [0.6, 'nodDown'], [0.85, 'rest']],
  no: [[0, 'rest'], [0.2, 'noL', 'angry'], [0.45, 'noR'], [0.7, 'noL'], [0.95, 'noR'], [1.2, 'rest', 'neutral']],
};
const JUMP = { joy: [0.5, 0.9, 0.11] }; // airborne from, to, height (model units)

export class Tiny {
  constructor(root) {
    this.root = root; this.B = {}; this.lids = {};
    root.traverse(o => { if (o.isBone) this.B[o.name] = o; if (o.name === 'lidL' || o.name === 'lidR') this.lids[o.name] = o; });
    this.rest = {}; for (const k in this.B) this.rest[k] = { p: this.B[k].position.clone(), q: this.B[k].quaternion.clone() };
    this.t = 0; this.action = null; this.at = 0; this.walking = 0; this.walkSpeed = 0; this.phase = 0;
    this.faceNow = { ...this._face('neutral') }; this.faceGoal = this._face('neutral');
    this.nextBlink = 1.5; this.blinkT = -1; this.look = new THREE.Vector2(); this.lookGoal = new THREE.Vector2();
  }
  _face(n) { const f = FACES[n] || FACES.neutral; const up = f.up ?? 0, lid = f.lid ?? 0;
    return { upL: f.upL ?? up, upR: f.upR ?? up, tilt: f.tilt ?? 0, lidL: f.lidL ?? lid, lidR: f.lidR ?? lid }; }
  face(name) { this.faceGoal = this._face(name); this.faceName = name; }
  act(name) { this.action = ACTIONS[name] ? name : null; this.at = 0; }
  walk(speed) { this.walkSpeed = speed; } // 0 = stand, 1 = normal walk
  lookAt(yawDeg, pitchDeg) { this.lookGoal.set(yawDeg, pitchDeg); }
  get busy() { return !!this.action; }

  _pose(dt) {
    const out = {}; const add = (p, w) => { for (const k in p) { const v = p[k]; const o = out[k] || (out[k] = [0, 0, 0]); o[0] += v[0] * w; o[1] += v[1] * w; o[2] += v[2] * w; } };
    let lift = 0;
    if (this.action) {
      const K = ACTIONS[this.action]; this.at += dt; const t = this.at;
      let i = 0; while (i < K.length - 1 && K[i + 1][0] <= t) i++;
      const a = K[i], b = K[Math.min(i + 1, K.length - 1)];
      const w = b === a ? 1 : ss(0, 1, (t - a[0]) / (b[0] - a[0]));
      if (b !== a && w > 0 && b[2] && this.faceName !== b[2]) this.face(b[2]); else if (a[2] && this.faceName !== a[2] && w === 0) this.face(a[2]);
      add(POSES[a[1]], 1 - w); add(POSES[b[1]], w);
      const j = JUMP[this.action]; if (j && t > j[0] && t < j[1]) { const u = (t - j[0]) / (j[1] - j[0]); lift = j[2] * 4 * u * (1 - u); }
      if (t >= K[K.length - 1][0]) this.action = null;
    } else add(REST, 1);
    // walk: legs, arms opposite, hips bob and sway
    this.walking += (this.walkSpeed - this.walking) * Math.min(1, dt * 4);
    const wk = this.walking; if (wk > 0.01) {
      this.phase += dt * 2 * Math.PI * 1.7 * Math.max(0.6, this.walkSpeed || 1); const s = Math.sin(this.phase), c = Math.cos(this.phase);
      const legL = [-26 * s * wk, 0, 0], legR = [26 * s * wk, 0, 0];
      add({ thighL: legL, thighR: legR, shinL: [Math.max(0, 40 * c) * wk, 0, 0], shinR: [Math.max(0, -40 * c) * wk, 0, 0],
        footL: [Math.max(0, -18 * c) * wk, 0, 0], footR: [Math.max(0, 18 * c) * wk, 0, 0],
        upperArmL: [24 * s * wk, 0, 0], upperArmR: [-24 * s * wk, 0, 0], foreArmL: [0, -10 * wk, 0], foreArmR: [0, 10 * wk, 0],
        hips: [0, 0.008 * Math.abs(c) * wk, 0], spine: [4 * wk, -5 * s * wk, 0], chest: [0, 4 * s * wk, 0], head: [0, 2 * s * wk, 0] }, 1);
      lift += 0; out.hips[2] = (out.hips[2] || 0) + 3 * s * wk; // sway (z, degrees)
    }
    // breathing, always
    const br = Math.sin(this.t * 2 * Math.PI / 3.6);
    add({ chest: [-1.2 * br, 0, 0], shoulderL: [0, 0, 1.2 * br], shoulderR: [0, 0, -1.2 * br], head: [0.8 * br, 0, 0] }, 1);
    // looking
    this.look.lerp(this.lookGoal, Math.min(1, dt * 5)); add({ head: [this.look.y, this.look.x * 0.8, 0], neck: [0, this.look.x * 0.2, 0] }, 1);
    return { out, lift };
  }

  update(dt) {
    this.t += dt; const { out, lift } = this._pose(dt);
    const e = new THREE.Euler(), q = new THREE.Quaternion();
    for (const k in this.B) {
      const b = this.B[k], r = this.rest[k]; if (k === 'browL' || k === 'browR') continue;
      b.position.copy(r.p); const v = out[k];
      if (k === 'hips' && v) { b.position.y += v[1] + lift; e.set(0, 0, v[2] * D); b.quaternion.copy(r.q).multiply(q.setFromEuler(e)); continue; }
      if (v) { e.set(v[0] * D, v[1] * D, v[2] * D); b.quaternion.copy(r.q).multiply(q.setFromEuler(e)); } else b.quaternion.copy(r.q);
    }
    // face: eases to its goal; blinks every 2–5 s
    const f = this.faceNow, g = this.faceGoal, k = Math.min(1, dt * 9);
    for (const n in g) f[n] += (g[n] - f[n]) * k;
    let bl = 0; if (this.blinkT >= 0) { this.blinkT += dt; const u = this.blinkT / 0.16; bl = u < 0.5 ? u * 2 : Math.max(0, 2 - u * 2); if (u >= 1) this.blinkT = -1; }
    else if ((this.nextBlink -= dt) <= 0) { this.blinkT = 0; this.nextBlink = 2 + Math.random() * 3; }
    for (const [n, s] of [['browL', 1], ['browR', -1]]) { const b = this.B[n]; if (!b) continue; b.position.copy(this.rest[n].p); b.position.y += n === 'browL' ? f.upL : f.upR;
      b.quaternion.copy(this.rest[n].q).multiply(q.setFromEuler(e.set(0, 0, f.tilt * D * s))); }
    for (const [n, v] of [['lidL', f.lidL], ['lidR', f.lidR]]) { const l = this.lids[n]; if (l) l.morphTargetInfluences[0] = Math.max(v, bl); }
  }
}
