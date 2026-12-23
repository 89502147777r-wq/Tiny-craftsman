import * as THREE from 'three';
import { MODEL_SCALE } from '../config.js';
import { FitJob, ease } from '../tools/fitJob.js';
import { gradeY } from '../world/outlines.js';

// A crew's pit (crews.js): the game's excavator stands on the street's side of it on ground not dug yet and backs away as it digs — two lanes,
// strips 1,35 m deep across each, the whole 35 cm at once, the face behind the bucket at some 50°; every bucketful swung into the truck beside
// the lane (the realist, 424: the soil went away by itself in dimples). The pose of the boom and the stick for a point — found on the
// machine itself (a table of its reaches, then a few steps nearer).
const M = 1 / MODEL_SCALE, MM = M / 1000, lerp = (a, b, u) => a + (b - a) * u;
// the reaches: [r, h] of the teeth over the machine's foot for a boom and a stick, the bucket's curl given; ik(r, h, curl) → [boom, stick]
export function reaches(app, x, z, yaw) {
  const E = app.machineTool.exc, LIM = E.lim || E.constructor.LIM, set = (p) => { [E.swing, E.boom, E.stick, E.curl] = p; [E.swingGoal, E.boomGoal, E.stickGoal, E.curlGoal] = p; E.heave = 0; E._apply(); };
  E.place(app.terrain, x, z, yaw); const v = new THREE.Vector3(), of = (b, s, c) => { set([0, b, s, c]); E.teethWorld(v); return [Math.hypot(v.x - E.x, v.z - E.z), v.y - E.y]; };
  const tables = new Map(), table = (c) => { if (tables.has(c)) return tables.get(c); const out = []; for (let i = 0; i <= 11; i++) for (let j = 0; j <= 11; j++) { const b = lerp(LIM.boom[0], LIM.boom[1], i / 11), s = lerp(LIM.stick[0], LIM.stick[1], j / 11); out.push([b, s, ...of(b, s, c)]); } tables.set(c, out); return out; };
  const memo = new Map(), ik = (r, h, c) => { const key = [Math.round(r / M * 20), Math.round(h / M * 20), c].join(); if (memo.has(key)) return memo.get(key); let q = null, bd = 1e9; for (const e of table(c)) { const d = Math.hypot(e[2] - r, e[3] - h); if (d < bd) { bd = d; q = e; } } let [b, s] = q, dl = 0.05; for (let n = 0; n < 9; n++) { let best = null; for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) { const B = Math.max(LIM.boom[0], Math.min(LIM.boom[1], b + i * dl)), S = Math.max(LIM.stick[0], Math.min(LIM.stick[1], s + j * dl)), [rr, hh] = of(B, S, c), d = Math.hypot(rr - r, hh - h); if (d < bd - 1e-7) { bd = d; best = [B, S]; } } if (best) [b, s] = best; else dl /= 2; } memo.set(key, [b, s]); return [b, s]; };
  return { set, ik };
}
export function crewDig(app, o) {
  const mt = app.machineTool, E = mt.exc, T = mt.truck, t = app.terrain; if (!E?.loaded || !T?.loaded) return false;
  const yF = gradeY(o), x0 = o.x0, x1 = o.x1, z0 = o.z0, z1 = o.z1, g0 = t.heightAt((x0 + x1) / 2, z0 - 0.5 * M), deep = g0 - yF, STEP = 1.35 * M, back = 3.1 * M, yaw = -Math.PI / 2;
  const was = { x: E.x, z: E.z, yaw: E.yaw, pose: E.pose(), load: E.load, vis: E.root.visible, tv: T.root.visible, tx: T.x, tz: T.z, tyaw: T.yaw, tl: T.load };
  const { set, ik } = reaches(app, (x0 + x1) / 2, z0 - 3 * M, yaw), v = new THREE.Vector3();
  // the scoops: lane by lane, from the far side to the street
  const lanes = 2, lw = (x1 - x0) / lanes, nA = Math.max(2, Math.round(lw / (1.45 * M))), nS = Math.max(2, Math.ceil((z1 - z0) / STEP)), st = (z1 - z0) / nS, list = [];
  for (let l = 0; l < lanes; l++) for (let k = 0; k < nS; k++) for (let i = 0; i < nA; i++) list.push({ l, k, x: x0 + l * lw + lw * (i + 0.5) / nA, w: lw / nA, z: z1 - k * st, first: k === 0 && i === 0 });
  // (the truck keeps beside the machine: the middle of its body where the bucket opens)
  T.place(t, x0 - 2.1 * M, (z0 + z1) / 2, -Math.PI / 2); T.root.updateMatrixWorld(true); const off0 = T.bodyBox ? T.bodyBox.getCenter(new THREE.Vector3()).applyMatrix4(T.root.matrixWorld).z - T.z : 0, tz = (zE) => zE + 1.6 * M - off0;
  const park = (l) => [l ? x1 + 2.1 * M : x0 - 2.1 * M, (z0 + z1) / 2], ex = (l) => x0 + (l + 0.5) * lw, n = list.length, per = 1.45, frac = Math.min(0.09, 0.8 / (n / lanes));
  const ix = (x) => Math.max(0, Math.min(t.rx, Math.round(t.toCellX(x)))), iz = (z) => Math.max(0, Math.min(t.rz, Math.round(t.toCellZ(z)))), inPit = (x, z) => x >= x0 && x <= x1 && z >= z0 && z <= z1;
  // the ground of a scoop cut up to where the teeth are (zc), its face sloped on ahead
  const cut = (q, zc) => { const a = ix(q.x - q.w / 2), b = ix(q.x + q.w / 2), c = iz(zc - deep), d = iz(q.z); for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) { const x = t.toWorldX(i), z = t.toWorldZ(j); if (!inPit(x, z)) continue; const k = j * t.nx + i, rough = (Math.sin(x * 97 + z * 31) + Math.sin(z * 143 - x * 57)) * 11 * MM, y = z >= zc ? yF + 20 * MM + rough : yF + (zc - z) * 1.15 + rough; if (y < t.nat[k]) { t.nat[k] = y; t.loose[k] = 0; t.lN[k] = 0; } } t._touch(a, c, b, d); };
  const sh = app.shovel; if (sh) sh.root.visible = false; E.root.visible = true; T.root.visible = true; T.tip = T.tipGoal = 0; T.load = 0; T._sync?.(); let lane = -1;
  app.journal.begin('pit-dig', { id: o.id, crew: 1 }, app.clock);
  const steps = list.map((q, m) => { let P = null, done = 0; return [per + (q.first ? 1.4 : 0), (u0) => {
    const T0 = per + (q.first ? 1.4 : 0), lead = q.first ? 1.4 / T0 : 0, zE = Math.min(q.z - st - back, t.toWorldZ(t.rz)), pr = list[m - 1], u = Math.max(0, (u0 - lead) / (1 - lead));
    // (to the next lane: the truck round to its side, the machine across)
    if (q.first) { const [px] = park(q.l), pz = tz(zE), f = ease(Math.min(1, u0 / Math.max(1e-6, lead))); if (lane !== q.l) { lane = q.l; T.load = 0; T._sync?.(); } T.place(t, px, lerp(pz - 9 * M, pz, f), -Math.PI / 2); if (pr) E.place(t, lerp(ex(pr.l), ex(q.l), f), lerp(pr.z - st - back, zE, f), yaw); else E.place(t, ex(q.l), zE, yaw); if (u0 < lead) { app.sfx?.engine?.('excavator', 0.5); return; } }
    else if (u < 0.2 && pr.k !== q.k) { const a = pr.z - st - back, f = ease(u / 0.2); E.place(t, ex(q.l), lerp(a, zE, f), yaw); T.place(t, park(q.l)[0], lerp(tz(a), tz(zE), f), -Math.PI / 2); } else { E.place(t, ex(q.l), zE, yaw); T.place(t, park(q.l)[0], tz(zE), -Math.PI / 2); }
    if (!P) {
      const X = ex(q.l), to = (x, z, h, c) => { const dx = x - X, dz = z - zE, r = Math.hypot(dx, dz); return [Math.atan2(-dz, dx) - yaw, ...ik(r, h, c), c]; }, [px] = park(q.l), foot = E.y, mid = zE + 1.6 * M, th = 2.5 * M;
      // (above the start; in; through to the near edge; up; over the truck; opened)
      P = [[0, to(q.x, q.z, 0.75 * M, 0.2)], [0.14, to(q.x, q.z - 0.1 * M, yF - foot, 0.2)], [0.42, to(q.x, q.z - st, yF - foot, 0.75)], [0.54, to(q.x, q.z - st, 0.9 * M, 1.45)], [0.74, to(px, mid, th, 1.45)], [0.86, to(px, mid, th, -0.7)], [1, to(list[m + 1]?.l === q.l ? list[m + 1].x : q.x, q.z - (list[m + 1]?.k !== q.k ? st : 0), 0.75 * M, 0.2)]];
    }
    let k = 1; while (k < P.length - 1 && u > P[k][0]) k++; const [ua, A] = P[k - 1], [ub, B] = P[k], f = ease(Math.max(0, Math.min(1, (u - ua) / (ub - ua)))); set(A.map((a, i) => { let b = B[i]; if (i === 0) b = a + Math.atan2(Math.sin(b - a), Math.cos(b - a)); return lerp(a, b, f); }));
    if (u > 0.13) cut(q, lerp(q.z, q.z - st, Math.min(1, (u - 0.13) / 0.29)));
    E.load = u < 0.16 ? 0 : u < 0.44 ? (u - 0.16) / 0.28 * 0.9 : u < 0.8 ? 0.9 : Math.max(0, 0.9 * (1 - (u - 0.8) / 0.07));
    if (u > 0.79 && !done) { done = 1; { const c = T.bodyBox.getCenter(new THREE.Vector3()).applyMatrix4(T.root.matrixWorld); c.z += Math.sin(m * 2.4) * 0.9 * M; c.y = E.mouthWorld(new THREE.Vector3()).y; T.pourAt(c, frac); } T.addMix(0, frac); app.sfx?.play?.('soil_dump', { at: v, vol: 0.7 }); }
    app.sfx?.engine?.('excavator', 0.55, 0.5 + 0.4 * Math.sin(u * 6)); if (u > 0.14 && u < 0.4 && Math.random() < 0.08) app.sfx?.play?.('shovel_dig', { vol: 0.5 });
  }]; });
  // (the bottom trimmed, the machines off: the truck away down the street, the excavator where it was)
  steps.push([1.3, (u) => { if (u > 0.05 && !steps.lev) { steps.lev = 1; t.levelTo(inPit, yF, [x0, z0, x1, z1]); } const [px] = park(lanes - 1), pz = tz(z0 - back); T.place(t, px, pz - 9 * M * ease(u), -Math.PI / 2); E.place(t, ex(lanes - 1), z0 - back + 0 * u, yaw); }]);
  const off = () => { app.sfx?.engine?.('excavator', 0); T.load = was.tl; T._sync?.(); T.root.visible = was.tv; if (was.tv) T.place(t, was.tx, was.tz, was.tyaw); E.root.visible = was.vis && !!mt.recOf?.('excavator'); E.load = was.load; if (E.root.visible) E.place(t, was.x, was.z, was.yaw); set(was.pose.slice(0, 4)); };
  new FitJob(app, { steps, onAbort: () => { off(); app.journal.cancel(); }, commit: () => { off(); t.levelTo(inPit, yF, [x0, z0, x1, z1]); app.journal.commit(app.clock); } });
  return true;
}
