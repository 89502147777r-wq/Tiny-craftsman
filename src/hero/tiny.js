// Tiny, the hero of the films. Body: clips in the model (recorded human motion, Quaternius UAL, CC0, retargeted) and
// gestures made for him; face: brow bones and lids driven here. Model: assets/models/hero/tiny.glb (scripts/hero/rig.py).
// const t = new Tiny(gltf); t.play('Idle_Loop'); t.face('happy'); every frame: t.update(dt).
import * as THREE from 'three';

const D = Math.PI / 180;
// up: brows up (model units, + surprise); tilt: degrees, + inner ends down (angry), − up (sad); lid: 0 open … 1 shut
export const FACES = {
  neutral:    { up: 0,      tilt: 0,   lid: 0 },
  happy:      { up: 0.005,  tilt: -4,  lid: 0.18 },
  surprised:  { up: 0.016,  tilt: -2,  lid: 0 },
  scared:     { up: 0.013,  tilt: -14, lid: 0 },
  angry:      { up: -0.006, tilt: 18,  lid: 0.32 },
  sad:        { up: 0.003,  tilt: -16, lid: 0.3 },
  suspicious: { upL: 0.012, upR: -0.005, tilt: 6, lidL: 0.1, lidR: 0.5 },
  thinking:   { upL: 0.010, upR: -0.002, tilt: -4, lid: 0.22 },
  proud:      { up: 0.003,  tilt: 3,   lid: 0.42 },
  sleepy:     { up: -0.002, tilt: -3,  lid: 0.7 },
};
// the lid is stored turned up 150° (hidden in the head); its edge reaches the eye's top at 108° and the bottom at 0°
const lidTurn = b => 150 - 108 + 108 * b - 42 * (1 - Math.min(1, b / 0.08));

export class Tiny {
  constructor(gltf) {
    this.root = gltf.scene; this.clips = Object.fromEntries(gltf.animations.map(c => [c.name, c]));
    this.mixer = new THREE.AnimationMixer(this.root); this.B = {};
    this.root.traverse(o => { if (o.isBone) this.B[o.name] = o; });
    this.root.updateMatrixWorld(true);
    const q = new THREE.Quaternion(), pq = new THREE.Quaternion();
    this.ctl = {};
    for (const n of ['browL', 'browR', 'lidL', 'lidR']) { const b = this.B[n]; if (!b) continue;
      b.getWorldQuaternion(q); b.parent.getWorldQuaternion(pq); const iq = q.clone().invert(), ipq = pq.clone().invert();
      const ws = new THREE.Vector3(); b.parent.getWorldScale(ws);
      this.ctl[n] = { b, q0: b.quaternion.clone(), p0: b.position.clone(),
        fwd: new THREE.Vector3(0, 0, 1).applyQuaternion(iq), side: new THREE.Vector3(1, 0, 0).applyQuaternion(iq),
        up: new THREE.Vector3(0, 1, 0).applyQuaternion(ipq).divideScalar(ws.y) }; }
    this.f = this._face('neutral'); this.goal = this._face('neutral'); this.nextBlink = 1.2; this.blinkT = -1; this.cur = null;
  }
  _face(n) { const f = FACES[n] || FACES.neutral; const up = f.up ?? 0, lid = f.lid ?? 0;
    return { upL: f.upL ?? up, upR: f.upR ?? up, tilt: f.tilt ?? 0, lidL: f.lidL ?? lid, lidR: f.lidR ?? lid }; }
  face(name) { this.goal = this._face(name); this.faceName = name; }
  // play a clip; loop clips (…_Loop) repeat, others play once and hold (then = clip to go on with)
  play(name, { fade = 0.25, then = null, speed = 1 } = {}) {
    const c = this.clips[name]; if (!c) return null; const a = this.mixer.clipAction(c);
    const loop = /_Loop$/.test(name) || !then && /Idle/.test(name);
    a.reset(); a.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity); a.clampWhenFinished = true; a.timeScale = speed; a.enabled = true;
    a.setEffectiveWeight(1); if (this.cur && this.cur !== a) a.crossFadeFrom(this.cur, fade, false); a.play(); this.cur = a; this.curName = name;
    if (!loop && then) { const done = e => { if (e.action === a) { this.mixer.removeEventListener('finished', done); this.play(then, { fade }); } }; this.mixer.addEventListener('finished', done); }
    return a;
  }
  update(dt) {
    this.mixer.update(dt);
    const f = this.f, g = this.goal, k = Math.min(1, dt * 9); for (const n in g) f[n] += (g[n] - f[n]) * k;
    let bl = 0; if (this.blinkT >= 0) { this.blinkT += dt; const u = this.blinkT / 0.17; bl = u < 0.45 ? u / 0.45 : Math.max(0, 1 - (u - 0.45) / 0.55); if (u >= 1) this.blinkT = -1; }
    else if ((this.nextBlink -= dt) <= 0) { this.blinkT = 0; this.nextBlink = 2 + Math.random() * 3.5; }
    const q = new THREE.Quaternion();
    for (const [n, s, up] of [['browL', 1, f.upL], ['browR', -1, f.upR]]) { const c = this.ctl[n]; if (!c) continue;
      c.b.position.copy(c.p0).addScaledVector(c.up, up); c.b.quaternion.copy(c.q0).multiply(q.setFromAxisAngle(c.fwd, -f.tilt * D * s)); }
    for (const [n, v] of [['lidL', f.lidL], ['lidR', f.lidR]]) { const c = this.ctl[n]; if (!c) continue;
      c.b.quaternion.copy(c.q0).multiply(q.setFromAxisAngle(c.side, lidTurn(Math.max(v, bl)) * D)); }
  }
}
