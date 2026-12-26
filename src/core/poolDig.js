import * as THREE from 'three';
import { wallUnits } from '../world/timberWalls.js';
import { MODEL_SCALE } from '../config.js';
import { ease } from '../tools/fitJob.js';
import { POOL, pitBox } from '../world/pool.js';
import { busy, toM } from '../world/poolKit.js';
import { reaches } from './crewDig.js';

// The pool's pit dug by the excavator (the owner, 2026-12-23; the realist 431: «a pit of 1,85 m with no machine»): it stands on the line of the pit
// on ground not dug yet and backs away along it, strip by strip — two cuts of 0,9 m each across the whole width; the truck beside it, also on
// undug ground (never at the edge of a pit that deep), takes the soil and goes away full, after every fourteen buckets.
const M = 1 / MODEL_SCALE, MM = M / 1000, lerp = (a, b, u) => a + (b - a) * u, V = THREE.Vector3;
const BACK = 3.1, SIDE = 2.95, TAIL = 3.1, AFT = 1.4, STEP = 1.1, LOAD = 14;   // (m: the machine's middle to the strip's near edge; the truck beside it; its tail behind; the truck's body behind the machine's middle: its nose a metre short of the edge)

// how the machines can stand: { d — the way they back, n — the side the truck is on, out — how far it can drive off, box — the ground they need, m };
// null — no room. props: false — the site's own things are not counted (a crew moves them aside)
export function digPlace(app, r, props = true) {
  if (Math.abs(r.u[0] * r.u[1]) > 1e-6) return null;
  const [x0, z0, x1, z1] = toM(pitBox(r)), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, long = x1 - x0 >= z1 - z0, U = wallUnits(app.objects).filter((u) => u.p), hx = U.length ? U.reduce((s, u) => s + u.p[0], 0) / U.length / M - cx : 0, hz = U.length ? U.reduce((s, u) => s + u.p[2], 0) / U.length / M - cz : 0; let best = null;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, -1], [0, 1]]) for (const sd of [1, -1]) {
    const nx = -dz * sd, nz = dx * sd, half = (dx ? x1 - x0 : z1 - z0) / 2, wide = (dx ? z1 - z0 : x1 - x0) / 2, lo = wide + 0.15, hi = Math.max(lo, SIDE + 1.1);
    // (from the pit's far end to the machine's tail at the last strip; across: the machine on the one side, the truck on the other)
    const span = (a0, a1, c0, c1) => { const X = [a0 * dx + c0 * nx, a1 * dx + c1 * nx], Z = [a0 * dz + c0 * nz, a1 * dz + c1 * nz]; return [cx + Math.min(...X), cz + Math.min(...Z), cx + Math.max(...X), cz + Math.max(...Z)]; };
    const end = half + BACK + TAIL, by = span(-half + 1, half, wide + 0.05, hi), behind = (o) => span(half + 0.05, o, -1.45, hi), o = { props, g: r.g, skip: r.id };
    if ((hi > wide + 0.1 && busy(app, by, o)) || busy(app, behind(end), o)) continue;
    let out = 0; while (out < 7 && !busy(app, span(end, end + out + 0.5, SIDE - 1.1, hi), o)) out += 0.5;
    const score = (long === !!dx ? 0 : 6) - out * 0.4 + (dz < 0 ? -0.5 : 0) + (nx * hx + nz * hz > 0 ? 1 : 0);   // (the truck rather on the side away from the house)
    if (!best || score < best.score) best = { score, d: [dx, dz], n: [nx, nz], half, wide, out, cx, cz, boxes: [by, behind(end + out)] };
  }
  return best;
}

// the steps of it for a FitJob (the journal's entry is the caller's); { steps, off } — off(): the machines as they were
export function digSteps(app, r, P) {
  const mt = app.machineTool, E = mt.exc, T = mt.truck, t = app.terrain, [dx, dz] = P.d, [nx, nz] = P.n, yF = r.g - POOL.pitDepth * MM, deep = POOL.pitDepth * MM;
  const was = { x: E.x, z: E.z, yaw: E.yaw, pose: E.pose(), load: E.load, vis: E.root.visible, sh: app.shovel?.root.visible, tv: T.root.visible, tx: T.x, tz: T.z, tyaw: T.yaw, tl: T.load }, pit = pitBox(r);
  const W = (a, c) => [(P.cx + a * dx + c * nx) * M, (P.cz + a * dz + c * nz) * M], yaw = Math.atan2(dz, -dx), v = new V(), { set, ik } = reaches(app, ...W(P.half + BACK, 0), yaw);
  T.place(t, ...W(P.half, SIDE), yaw); T.root.updateMatrixWorld(true); const bc = T.bodyBox.getCenter(new V()).applyMatrix4(T.root.matrixWorld), off0 = ((bc.x - T.x) * dx + (bc.z - T.z) * dz) / M;   // (the middle of its body from its own middle, along)
  const nS = Math.ceil(2 * P.half / STEP), st = 2 * P.half / nS, nA = 3, w = 2 * P.wide / nA, list = []; for (let k = 0; k < nS; k++) for (let l = 0; l < 2; l++) for (let i = 0; i < nA; i++) list.push({ k, l, a: -P.half + k * st, c: (i - (nA - 1) / 2) * w });
  const per = Math.max(1.05, Math.min(1.45, 56 / list.length)), aE = (k) => -P.half + (k + 1) * st + BACK, park = (a, away = 0) => T.place(t, ...W(a - off0 + AFT + away, SIDE), yaw), away = Math.max(1, P.out);
  const inPit = (x, z) => x >= pit[0] && x <= pit[2] && z >= pit[1] && z <= pit[3];
  // the ground cut: a scoop c0…c1 across, from a0 to where the teeth are (at); down to yL, its face sloped on ahead of it
  const cut = (q, at, yL) => { const reach = deep / M, A = [W(q.a - 0.02, q.c - w / 2), W(at + reach, q.c + w / 2)], X = A.map((p) => p[0]), Z = A.map((p) => p[1]), cl = (k, n) => Math.max(0, Math.min(n, Math.round(k))), ia = cl(t.toCellX(Math.min(...X)), t.rx), ib = cl(t.toCellX(Math.max(...X)), t.rx), ja = cl(t.toCellZ(Math.min(...Z)), t.rz), jb = cl(t.toCellZ(Math.max(...Z)), t.rz);
    for (let j = ja; j <= jb; j++) for (let i = ia; i <= ib; i++) { const x = t.toWorldX(i), z = t.toWorldZ(j); if (!inPit(x, z)) continue; const a = (x / M - P.cx) * dx + (z / M - P.cz) * dz, c = (x / M - P.cx) * nx + (z / M - P.cz) * nz; if (Math.abs(c - q.c) > w / 2 + 0.02) continue; const k = j * t.nx + i, rough = (Math.sin(x * 97 + z * 31) + Math.sin(z * 143 - x * 57)) * 14 * MM, y = yL + rough + (a > at ? (a - at) * M * 1.6 : 0); if (y < t.nat[k]) { t.nat[k] = y; t.loose[k] = 0; t.lN[k] = 0; } } t._touch(ia, ja, ib, jb); };
  const sh = app.shovel; if (sh) sh.root.visible = false; E.root.visible = T.root.visible = true; T.tip = T.tipGoal = 0; T.load = 0; T._sync?.(); E.load = 0;
  const LEAD = 1.5, steps = list.map((q, m) => { const trip = m % LOAD === 0, dur = per + (trip ? LEAD : 0), lead = trip ? LEAD / dur : 0, yL = lerp(r.g, yF, (q.l + 1) / 2) + 25 * MM, pr = list[m - 1], nxq = list[m + 1]; let K = null, poured = false; return [dur, (u0) => {
    const u = Math.max(0, (u0 - lead) / (1 - lead)), a1 = aE(q.k), a0 = pr ? aE(pr.k) : a1, moved = a1 !== a0, f = moved ? ease(Math.min(1, u / 0.2)) : 1, aa = lerp(a0, a1, f); E.place(t, ...W(aa, 0), yaw);
    // (a full truck goes, an empty one comes)
    if (trip && u0 < lead) { const g = u0 / lead, go = m > 0 && g < 0.5; if (!go && T.load > 0) { T.load = 0; T._sync?.(); } park(a0, away * (go ? ease(g * 2) : 1 - ease(m > 0 ? g * 2 - 1 : g))); app.sfx?.engine?.('excavator', 0.45); return; } if (trip && T.load > 0 && !poured && u < 0.5) { T.load = 0; T._sync?.(); }
    park(aa);
    if (!K) {
      const [X, Z] = W(a1, 0), to = (a, c, h, curl) => { const [x, z] = W(a, c), ex = x - X, ez = z - Z; return [Math.atan2(-ez, ex) - yaw, ...ik(Math.hypot(ex, ez), h, curl), curl]; }, y = yL - E.y, H = 2.5 * M, A0 = Math.max(q.a, a1 - 4.3), over = q.l ? 0.4 * M : 0.7 * M;
      K = [[0, to(A0, q.c, over, 0.2)], [0.16, to(A0 + 0.1, q.c, y, 0.2)], [0.42, to(q.a + st, q.c, y, 0.75)], [0.54, to(q.a + st, q.c, 0.95 * M, 1.45)], [0.74, to(a1 + AFT, SIDE, H, 1.45)], [0.86, to(a1 + AFT, SIDE, H, -0.7)], [1, to(Math.max((nxq || q).a, a1 - 4.3), (nxq || q).c, 0.7 * M, 0.2)]];
    }
    let k = 1; while (k < K.length - 1 && u > K[k][0]) k++; const [ua, A] = K[k - 1], [ub, B] = K[k], e = ease(Math.max(0, Math.min(1, (u - ua) / (ub - ua)))); set(A.map((a, i) => { let b = B[i]; if (i === 0) b = a + Math.atan2(Math.sin(b - a), Math.cos(b - a)); return lerp(a, b, e); }));
    if (u > 0.15) cut(q, lerp(q.a, q.a + st, Math.min(1, (u - 0.15) / 0.27)), yL);
    E.load = u < 0.18 ? 0 : u < 0.44 ? (u - 0.18) / 0.26 * 0.9 : u < 0.8 ? 0.9 : Math.max(0, 0.9 * (1 - (u - 0.8) / 0.07));
    if (u > 0.79 && !poured) { poured = true; const c = T.bodyBox.getCenter(new V()).applyMatrix4(T.root.matrixWorld), s = Math.sin(m * 2.4) * 0.9 * M; c.x += dx * s; c.z += dz * s; c.y = E.mouthWorld(new V()).y; T.pourAt(c, 0.062); T.addMix(0, 0.062); app.sfx?.play?.('soil_dump', { at: v.copy(c), vol: 0.7 }); }
    app.sfx?.engine?.('excavator', 0.55, 0.5 + 0.4 * Math.sin(u * 6)); if (u > 0.15 && u < 0.4 && Math.random() < 0.08) app.sfx?.play?.('shovel_dig', { vol: 0.5 });
  }]; });
  steps.push([1.2, (u) => { E.place(t, ...W(aE(nS - 1), 0), yaw); park(aE(nS - 1), away * ease(u)); }]);
  const off = () => { app.sfx?.engine?.('excavator', 0); if (sh) sh.root.visible = was.sh; T.load = was.tl; T._sync?.(); T.root.visible = was.tv; if (was.tv) T.place(t, was.tx, was.tz, was.tyaw); E.root.visible = was.vis && !!mt.recOf?.('excavator'); E.load = was.load; if (E.root.visible) E.place(t, was.x, was.z, was.yaw); set(was.pose.slice(0, 4)); };
  return { steps, off, n: list.length };
}
// the machines read in (they come when they are first needed): true — here, false — on their way, null — cannot be had
let coming = null, lost = false;
export function machinesHere(app) {
  const mt = app.machineTool; if (mt.exc?.loaded && mt.truck?.loaded) return true; if (lost) return null;
  if (!coming) { const t0 = performance.now(); coming = { t0, p: Promise.all([mt.ensureExc(), mt.ensureTruck()]).catch(() => { lost = true; }) }; } if (performance.now() - coming.t0 > 25000) lost = true; return lost ? null : false;
}
export const machinesCome = () => coming?.p;
