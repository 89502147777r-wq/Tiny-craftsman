import { MODEL_SCALE, M_SAND, M_G5, M_G20 } from '../config.js';
import { PRICE, PALLETS } from './budget.js';
import { contains, isClosed } from '../world/outlines.js';
import { boxOf } from '../tools/freeBrick.js';
import { plan as beltPlan, toWorld as beltWorld } from '../tools/belt.js';
import { wallUnits, TW } from '../world/timberWalls.js';
import { findOpenings } from '../tools/windowFit.js';
import { done as roofDone, roofArea } from '../world/roof.js';

// What the player has built with no project (the owner, 2026-12-23: «разве я не могу строить произвольные строения сам и продавать их?» → «Делай»): the plot
// parted into its buildings — a house, a garage, a bath-house, a row of them — and each one read off the records as it stands: the storeys (m² walled in
// all round and under a roof), what it lacks (a roof, a door, windows in its openings — nothing else makes it unfinished), and what it has cost: the
// materials at the till's own prices, the work as a good crew would charge. The price is levels.js's. Against the projects built whole: ± 8 % (test 2ow).
const S = MODEL_SCALE, MM = 1 / 1000 / S, C = 100 * MM, M2C = 0.01;   // (the plan: cells of 100 mm)
// a good crew's work: m² of a slab in the ground, m³ of masonry, m² of a floor over, m² of a roof, a window, m³ of a column, m of a railing (crews.js: CREWS[…].rate[1])
const WORK = { slab: 45, mason: 72, floor: 0.34 * 72, roof: 27, flat: 0.8 * 27, window: 90, column: 110, rail: 40, pile: 45, sill: 160, timber: 130, casing: 70 };   // (a screw pile with its head; m³ of the bottom beams and the joists, of timber walls; an opening's casing)
const isGate = (w) => String(w.key).startsWith('gar'), isDoor = (w) => /^(door|gar)/.test(String(w.key)) || w.key === 'portal';

export function buildingsOf(app) {
  const O = app.objects, t = app.terrain, B = app.budget, units = wallUnits(O).filter((u) => u.p && u.s && u.q && u.kind !== 'prop').map(boxOf);
  const belts = O.all('belt').filter((b) => b.kind !== 'pool' && !b.poolId), slabs = belts.filter((b) => b.kind === 'slab' && b.fill >= 0.9), cols = O.all('column').filter((c) => (c.fill || 0) > 0.5 || c.stage >= 3), wins = [...O.all('window'), ...O.all('door'), ...O.all('garage')].filter((w) => w.x != null);
  const outs = O.all('outline').filter((o) => !o.pool && (o.kind === 'rect' || isClosed(o) || o.width));   // (a pool's pit is the plot's money, yardValue.js — not a foundation)
  // ---- the plan of the plot: what stands where ----
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; const grow = (x, z) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); };
  for (const b of units) { const r = Math.hypot(b.hl, b.hw); grow(b.x - r, b.z - r); grow(b.x + r, b.z + r); }
  for (const o of outs) for (const [x, z] of o.kind === 'rect' ? [[o.x0, o.z0], [o.x1, o.z1]] : o.pts) { const w = (o.width || 0) / 2; grow(x - w, z - w); grow(x + w, z + w); }
  for (const c of cols) grow(c.x, c.z); for (const b of slabs) for (const [i, j] of beltPlan(b).cells) grow(...beltWorld(b, i * b.c, j * b.c));
  // (the frame on its piles: as wide as its beams)
  const beams = [...O.all('sill'), ...O.all('joist')].map((r) => { const m = (r.s0 + r.s1) / 2, X = r.d === 'x'; return { r, x: X ? m : r.c, z: X ? r.c : m, ux: X ? 1 : 0, uz: X ? 0 : 1, hl: (r.s1 - r.s0) / 2, hw: (r.w || 50) * MM / 2 }; }); for (const b of beams) { const l = Math.hypot(b.hl, b.hw); grow(b.x - l, b.z - l); grow(b.x + l, b.z + l); }
  if (x0 > x1) return { items: [] };
  x0 -= 6 * C; z0 -= 6 * C; const ni = Math.min(900, Math.ceil((x1 - x0) / C) + 6), nj = Math.min(900, Math.ceil((z1 - z0) / C) + 6), N = ni * nj, at = (x, z) => { const i = Math.floor((x - x0) / C), j = Math.floor((z - z0) / C); return i < 0 || j < 0 || i >= ni || j >= nj ? -1 : j * ni + i; };
  const boxOn = (g, b, pad = 30 * MM) => { const r = Math.hypot(b.hl, b.hw) + pad; for (let i = Math.floor((b.x - r - x0) / C); i <= (b.x + r - x0) / C; i++) for (let j = Math.floor((b.z - r - z0) / C); j <= (b.z + r - z0) / C; j++) { if (i < 0 || j < 0 || i >= ni || j >= nj) continue; const dx = x0 + (i + 0.5) * C - b.x, dz = z0 + (j + 0.5) * C - b.z; if (Math.abs(dx * b.ux + dz * b.uz) <= b.hl + pad && Math.abs(-dx * b.uz + dz * b.ux) <= b.hw + pad) g[j * ni + i] = 1; } };
  const lineOn = (g, x, z, dx, dz, l) => { for (let s = 0; s <= l; s += C * 0.4) for (const e of [-0.5, 0.5]) { const k = at(x + dx * s - dz * e * C, z + dz * s + dx * e * C); if (k >= 0) g[k] = 1; } };
  const winOn = (g, w) => { if (w.corner) { for (const [P, d, l] of [[w.corner.O, w.corner.dA, w.corner.wA], [w.corner.O, w.corner.dB, w.corner.wB]]) if (P && d && l) lineOn(g, P[0], P[1], d[0], d[1], l * MM); return; } const c = Math.cos(w.yaw || 0), s = -Math.sin(w.yaw || 0), h = (w.w || 1000) * MM / 2 + C; lineOn(g, w.x - c * h, w.z - s * h, c, s, 2 * h); };
  const beltMask = (b) => { const m = new Uint8Array(N), E = b.c > C ? [0.25, 0.75] : [0.5]; for (const [i, j] of beltPlan(b).cells) for (const a of E) for (const e of E) { const k = at(...beltWorld(b, (i + a) * b.c, (j + e) * b.c)); if (k >= 0) m[k] = 1; } return m; };
  const slabM = new Map(slabs.map((b) => [b.id, beltMask(b)]));
  // the ground's works under the outlines: per cell what was dug, brought, cast
  const G = new Uint8Array(N), foot = new Uint8Array(N), L = t.lH.length / t.nat.length;
  for (const o of outs) { const P = o.kind === 'rect' ? [[o.x0, o.z0], [o.x1, o.z1]] : o.pts, w = (o.width || 0) / 2, strip = o.kind !== 'rect', a = Math.min(...P.map((q) => q[0])) - w, b = Math.max(...P.map((q) => q[0])) + w, c = Math.min(...P.map((q) => q[1])) - w, d = Math.max(...P.map((q) => q[1])) + w;
    for (let i = Math.max(0, Math.floor((a - x0) / C)); i <= (b - x0) / C && i < ni; i++) for (let j = Math.max(0, Math.floor((c - z0) / C)); j <= (d - z0) / C && j < nj; j++) { const x = x0 + (i + 0.5) * C, z = z0 + (j + 0.5) * C; if (t.inside(x, z) && contains(o, x, z)) { const k = j * ni + i; G[k] = strip ? 2 : 1; const q = t.index(x, z); if (t.conc[q] > 100 * MM || t.orig[q] - t.nat[q] > 200 * MM) foot[k] = 1; } } }
  // (the floor on the ground between strips, 441: its cells; the concrete told there is 100 mm of it boards)
  for (const f of O.all('floor')) for (const [a, b, c, d] of f.rects) for (let i = Math.max(0, Math.floor((a - x0) / C)); i <= (c - x0) / C && i < ni; i++) for (let j = Math.max(0, Math.floor((b - z0) / C)); j <= (d - z0) / C && j < nj; j++) { const k = j * ni + i; if (G[k]) continue; G[k] = 3; foot[k] = 1; }
  for (const b of beams) if (b.r.type === 'sill') boxOn(foot, b); for (const b of units) boxOn(foot, b); for (const c of cols) boxOn(foot, { x: c.x, z: c.z, ux: 1, uz: 0, hl: (c.a || 300) * MM / 2, hw: (c.a || 300) * MM / 2 }); for (const m of slabM.values()) for (let k = 0; k < N; k++) if (m[k]) foot[k] = 1;
  // ---- the buildings: what touches (within 200 mm) is one ----
  const lab = new Int16Array(N), items = []; let n = 0;
  for (let s = 0; s < N; s++) { if (!foot[s] || lab[s]) continue; n++; const st = [s]; lab[s] = n; let m = 0; while (st.length) { const k = st.pop(), i = k % ni, j = (k - i) / ni; m++; for (let a = Math.max(0, i - 2); a <= Math.min(ni - 1, i + 2); a++) for (let b = Math.max(0, j - 2); b <= Math.min(nj - 1, j + 2); b++) { const q = b * ni + a; if (foot[q] && !lab[q]) { lab[q] = n; st.push(q); } } }
    items.push({ id: n, cells: m, mat: { earth: 0, found: 0, walls: 0, roof: 0, open: 0 }, work: { earth: 0, found: 0, walls: 0, roof: 0, open: 0 }, units: [], cols: [], wins: [], slabs: [], stairs: 0, holes: 0 }); }
  if (!items.length) return { items: [] };
  const who = (x, z) => { const i = Math.floor((x - x0) / C), j = Math.floor((z - z0) / C); for (let r = 0; r <= 60; r++) for (let a = -r; a <= r; a++) for (const [p, q] of [[i + a, j - r], [i + a, j + r], [i - r, j + a], [i + r, j + a]]) if (p >= 0 && q >= 0 && p < ni && q < nj && lab[q * ni + p]) return items[lab[q * ni + p] - 1]; return null; };
  const till = (r, was = null) => { let v = 0; try { B._priceRec(r.type, was, r, (usd) => { if (usd > 0) v += usd; }); } catch { /* an old record */ } return v; };
  const put = (it, part, mat, work = 0) => { if (it) { it.mat[part] += mat; it.work[part] += work; } };
  // ---- what each has cost ----
  { const sum = items.map(() => ({ n: 0, dug: 0, sand: 0, grav: 0, conc: 0, on: 0, edge: 0 })), near = (k) => (lab[k] ? sum[lab[k] - 1] : null);
    for (let k = 0; k < N; k++) { if (!G[k]) continue; const s = near(k); if (!s) continue; const i = k % ni, j = (k - i) / ni, q = t.index(x0 + (i + 0.5) * C, z0 + (j + 0.5) * C), deep = G[k] === 2 ? 1500 : 400; s.n++; s.dug += Math.max(0, Math.min(deep, (t.orig[q] - t.nat[q]) / MM)) / 1000;
      for (let l = 0; l < t.lN[q]; l++) { const m = t.lM[q * L + l], v = Math.min(300, t.lH[q * L + l] / MM) / 1000; if (m === M_SAND) s.sand += v; if (m === M_G5 || m === M_G20) s.grav += v; }
      const c = Math.min(deep, t.conc[q] / MM) / 1000; if (c > 0.1) { s.conc += G[k] === 3 ? Math.max(0, c - 0.1) : c; if (G[k] === 3) s.warm = (s.warm || 0) + 1; s.on++; for (const e of [k - 1, k + 1, k - ni, k + ni]) if (!G[e]) s.edge += 0.1; } }
    items.forEach((it, i) => { const s = sum[i], A = s.n * M2C; if (!s.n) return; put(it, 'earth', (s.dug * PRICE.haul + s.sand * PRICE.sand + s.grav * PRICE.gravel) * M2C, WORK.slab * A / 3 * Math.min(1, s.dug / s.n / 0.3)); put(it, 'found', s.conc * M2C * PRICE.concrete + s.on * M2C * 22 + (s.warm || 0) * M2C * (PRICE.floor.film + 2 * PRICE.floor.xps50 - 8) + s.edge * 0.5 * PRICE.board, WORK.slab * s.on * M2C * 2 / 3); it.dug = s.dug / s.n; it.slab = s.on * M2C; }); }
  for (const b of beams) { const it = who(b.x, b.z); put(it, 'found', till(b.r), WORK.sill * 4 * b.hl * b.hw * (b.r.h || b.r.w) * MM * S ** 3); if (it && b.r.type === 'joist') it.slab = (it.slab || 0) + 2 * b.hl * S * 0.6; }
  for (const r of O.all('spile')) if (r.stage) put(who(r.x, r.z), 'found', till(r), WORK.pile);
  for (const h of O.all('lhouse')) for (const o of h.ops) if (o.cased) put(who(h.x, h.z), 'open', PRICE.log.case, WORK.casing);
  for (const b of units) { const it = who(b.x, b.z), u = b.u; if (!it) continue; it.units.push(b); if (u.kind === 'timber') { if (u.log) put(it, 'walls', till(u.log), WORK.timber * (u.log.s1 - u.log.s0) * S * u.log.w / 1000 * TW.h / 1000); continue; } const P = PALLETS[u.kind]; put(it, 'walls', u.lintel || !P ? till(u) : P.usd / P.n, u.lintel ? 0 : WORK.mason * 4 * b.hl * b.hw * (b.top - b.bot) * S ** 3); }
  const cages = O.all('cage'), mid = (b) => { const c = beltPlan(b).cells, q = c[c.length >> 1]; return q ? beltWorld(b, (q[0] + 0.5) * b.c, (q[1] + 0.5) * b.c) : [b.o[0], b.o[1]]; };
  // (a beam cast over the walls of two buildings at once is one record: to each — its share)
  for (const b of belts) {
    const P = beltPlan(b).cells, to = new Map(); for (const [i, j] of P) { const it = who(...beltWorld(b, (i + 0.5) * b.c, (j + 0.5) * b.c)); if (it) to.set(it, (to.get(it) || 0) + 1 / P.length); }
    const slab = b.kind === 'slab', A = (b.lv || []).length * (b.c * S) ** 2; let v = till(b) + till(b, { ...b, lv: (b.lv || []).map(() => 0) }); for (const c of cages) if (c.beltId === b.id) v += till(c);
    for (const [it, k] of to) { put(it, slab ? 'walls' : 'roof', v * k, slab ? WORK.floor * A * (b.fill || 0) * k : 0); if (slabM.has(b.id) && k > 0.05) it.slabs.push(b); }
  }
  for (const c of cols) { const it = who(c.x, c.z), a = (c.a || 300) / 1000; if (it) it.cols.push(c); put(it, 'walls', till(c), WORK.column * a * a * c.h * S); }
  for (const w of wins) { const it = who(w.x, w.z); if (it) it.wins.push(w); put(it, 'open', till(w), WORK.window); }
  for (const r of O.all('dpc')) put(who((r.a[0] + r.b[0]) / 2, (r.a[1] + r.b[1]) / 2), 'walls', till(r));
  for (const r of O.all('rail')) if (r.a && r.b) put(who((r.a[0] + r.b[0]) / 2, (r.a.at(-1) + r.b.at(-1)) / 2), 'walls', till(r), WORK.rail * (r.len || 1000) / 1000);
  for (const r of O.all('rwin')) if (r.x != null) put(who(r.x, r.z), 'open', till(r), WORK.window);
  const placeOf = (r) => { const p = r.o || r.p || r.a || (r.x != null ? [r.x, r.z] : null); return p ? [p[0], p.at(-1)] : null; };
  for (const r of O.all('stair')) { if (r.kind !== 'ready' && !(r.fill >= 0.9)) continue; const p = placeOf(r), it = (p && who(...p)) || items.reduce((a, b) => (b.slabs.length > a.slabs.length ? b : a)); it.stairs++; put(it, 'walls', r.kind === 'ready' ? till(r) : PRICE.stair * 0.7, 300); }
  // the roofs: what is under them (cells), the share of each that is done
  const cover = new Uint8Array(N);
  for (const r of O.all('proof')) { const w0 = r.wings?.[0]; if (!w0) continue; const it = who(w0.cx, w0.cz), d = r.done || {}, A = r.wings.reduce((s, w) => s + 4 * (w.A * S + 0.5) * (w.B * S + 0.5), 0), k = ['plate', 'joists', 'ridge', 'frame', 'memb', 'battens', 'cover', 'trim'].filter((s) => d[s] === true).length / 8; put(it, 'roof', till(r), WORK.roof * A * k);
    if (d.cover === true) for (const w of r.wings) boxOn(cover, { x: w.cx, z: w.cz, ux: w.ux, uz: w.uz, hl: w.A, hw: w.B }, 250 * MM); }
  for (const r of O.all('roof')) { const b = O.get(r.slab); if (!b || !(b.fill >= 0.9)) continue; const it = who(...mid(b)); let ok = r.stage >= 4; try { ok ||= roofDone(b, roofArea(b, O.all('unit')), r.memS).full; } catch { /* an old record */ } const m = slabM.get(b.id) || beltMask(b); let a = 0; for (let k = 0; k < N; k++) if (m[k]) { a++; if (ok) cover[k] = 1; } put(it, 'roof', till(r), WORK.flat * a * M2C * (ok ? 1 : 0.5)); }
  // A terrace under the house's own roof (the owner, 443: «сделал дом с террасой под одной крышей, а игра требует окна и дверь»): posts, a beam
  // over them, no walls between — it is outdoors, its gaps are no openings to be glazed; the house's wall behind it is an outside wall. A room is
  // one when much of its edge has nothing under the beam (≥ 30 %), or any of it and a window looks into it out of another room. The gaps the
  // player has glazed (he may: any gap takes a window) count as gaps while one is left open; all glazed — it is a room. Its
  // cells are told as outside in `out` (after the storey's m² are counted: it is floor under a roof all the same).
  function terraces(out, g, solid, glass, wn) {
    // (a sliver of a beam or a lintel along a wall is the wall's: only what is over a gap is left open)
    const wall = new Uint8Array(N); for (let k = ni + 1; k < N - ni - 1; k++) if (solid[k] || (g[k] && (solid[k - 1] || solid[k + 1] || solid[k - ni] || solid[k + ni] || solid[k - ni - 1] || solid[k - ni + 1] || solid[k + ni - 1] || solid[k + ni + 1]))) wall[k] = 1;
    const room = new Int16Array(N), R = [null];
    for (let s = 0; s < N; s++) { if (out[s] || wall[s] || room[s]) continue; const q = { n: 0, open: 0, glaz: 0, shut: 0, cells: [], eye: false }, st = [s]; R.push(q); room[s] = R.length - 1; while (st.length) { const k = st.pop(); q.n++; q.cells.push(k); for (const e of [k - 1, k + 1, k - ni, k + ni]) { if (e < 0 || e >= N) continue; if (out[e]) q.open++; else if (glass[e]) q.glaz++; else if (wall[e]) q.shut++; else if (!room[e]) { room[e] = R.length - 1; st.push(e); } } } }
    const share = (q) => (q.open ? (q.open + q.glaz) / (q.open + q.glaz + q.shut) : 0), side = (w, s) => { const c = Math.cos(w.yaw || 0), n = Math.sin(w.yaw || 0); for (const d of [400, 550, 700]) { const k = at(w.x + n * s * d * MM, w.z + c * s * d * MM); if (k >= 0 && room[k]) return R[room[k]]; } return null; };
    for (const w of wn) { const a = side(w, 1), b = side(w, -1); if (a && b && a !== b) (share(a) > share(b) ? a : b).eye = true; }
    const T = R.filter((q) => q && q.n * M2C >= 1 && (share(q) >= 0.3 || (q.eye && share(q) > 0))); if (T.length === R.filter((q) => q && q.n * M2C >= 1).length) return;   // (all of it open — a shelter, no house with a terrace)
    for (const q of T) for (const k of q.cells) out[k] = 1;
  }
  // ---- its storeys, and what it lacks ----
  let gaps = null;
  for (const it of items) {
    const W = it.units.filter((b) => !b.u.lintel), low = [...W.map((b) => b.bot), ...it.wins.map((w) => w.y ?? Infinity)], base = low.length ? Math.min(...low) : Infinity; it.x = it.z = 0; it.area = it.shut = 0; it.floors = []; it.roof = 0; it.empty = !W.length && !it.wins.length;
    let cx = 0, cz = 0, cn = 0, ax = 1e9, bx = -1e9, az = 1e9, bz = -1e9; for (let k = 0; k < N; k++) if (lab[k] === it.id) { const i = k % ni, j = (k - i) / ni; cx += i; cz += j; cn++; ax = Math.min(ax, i); bx = Math.max(bx, i); az = Math.min(az, j); bz = Math.max(bz, j); } it.x = x0 + (cx / cn + 0.5) * C; it.z = z0 + (cz / cn + 0.5) * C; it.size = [(bx - ax + 1) / 10, (bz - az + 1) / 10];
    if (!Number.isFinite(base)) continue;
    const lv = [base]; for (const y of it.slabs.map((b) => b.top + b.H).sort((a, b) => a - b)) if (y > lv.at(-1) + 1800 * MM) lv.push(y);
    const inside = new Uint8Array(N), masks = [];
    for (const y of lv) {
      const g = new Uint8Array(N); let high = 0;
      for (const b of it.units) if (b.top > y + 100 * MM && b.bot < y + 2900 * MM && b.bot > y - 400 * MM) { boxOn(g, b); if (!b.u.lintel) high = Math.max(high, b.top - y); }
      for (const c of it.cols) if (c.y0 + c.h > y + 1500 * MM && c.y0 < y + 1500 * MM) { boxOn(g, { x: c.x, z: c.z, ux: 1, uz: 0, hl: (c.a || 300) * MM / 2, hw: (c.a || 300) * MM / 2 }); high = Math.max(high, c.y0 + c.h - y); }
      const solid = new Uint8Array(N), glass = new Uint8Array(N), wn = [];   // (what closes a room at the height of a man's hip: walls, posts, windows and doors — not a beam or a lintel over a gap)
      for (const b of it.units) if (!b.u.lintel && b.bot < y + 800 * MM && b.top > y + 700 * MM) boxOn(solid, b);
      for (const c of it.cols) if (c.y0 + c.h > y + 1500 * MM && c.y0 < y + 700 * MM) boxOn(solid, { x: c.x, z: c.z, ux: 1, uz: 0, hl: (c.a || 300) * MM / 2, hw: (c.a || 300) * MM / 2 });
      for (const w of it.wins) if (w.y > y - 300 * MM && w.y < y + 2200 * MM) { winOn(solid, w); if (!isDoor(w) && w.y < y + 350 * MM) winOn(glass, w); if (!isDoor(w) && !w.corner) wn.push(w); }
      for (const w of it.wins) if (w.y > y - 300 * MM && w.y < y + 2200 * MM) { winOn(g, w); high = Math.max(high, w.y + (w.h || 2000) * MM - y); }
      for (const b of belts) if (b.kind !== 'slab' && b.fill > 0.9 && b.top > y + 1800 * MM && b.top < y + 3300 * MM) { const m = beltMask(b); for (let k = 0; k < N; k++) if (m[k] && lab[k] === it.id) g[k] = 1; }
      if (high < 2000 * MM) continue;
      const out = new Uint8Array(N), st = []; for (let i = 0; i < ni; i++) st.push(i, (nj - 1) * ni + i); for (let j = 0; j < nj; j++) st.push(j * ni, j * ni + ni - 1);
      while (st.length) { const k = st.pop(); if (out[k] || g[k]) continue; out[k] = 1; const i = k % ni; if (i) st.push(k - 1); if (i < ni - 1) st.push(k + 1); if (k >= ni) st.push(k - ni); if (k < N - ni) st.push(k + ni); }
      const over = it.slabs.filter((b) => b.top > y + 1700 * MM).map((b) => slabM.get(b.id)); let room = 0, shut = 0, a = 0;
      for (let k = 0; k < N; k++) if (!out[k]) { shut++; if (!g[k]) room++; if (cover[k] || over.some((m) => m[k])) a++; inside[k] = 1; }
      if (room * M2C < 1.5) continue; terraces(out, g, solid, glass, wn); it.floors.push({ y, area: a * M2C, shut: shut * M2C }); masks.push([y, out, g]); it.shut += shut * M2C;
    }
    // (a floor up with no stair to it is not paid for as floor)
    it.noStair = Math.max(0, it.floors.length - 1 - it.stairs); if (it.noStair) it.floors.length -= it.noStair; it.area = it.floors.reduce((s, f) => s + f.area, 0);
    let all = 0, dry = 0; for (let k = 0; k < N; k++) if (inside[k]) { all++; if (cover[k]) dry++; } it.roof = all ? dry / all : 0;
    // (the openings of the outside walls with nothing in them)
    if (masks.length) { try { gaps ||= findOpenings(app); } catch { gaps = []; }
      for (const o of gaps) { if (o.x == null || !(o.w > 0.35 * (o.w > 50 ? 1000 : 1 / S))) continue; const c = Math.cos(o.yaw || 0), s = Math.sin(o.yaw || 0), m = masks.reduce((a, q) => (o.y0 + 100 * MM > q[0] - 300 * MM ? q : a), masks[0]), k1 = at(o.x + s * 500 * MM, o.z + c * 500 * MM), k2 = at(o.x - s * 500 * MM, o.z - c * 500 * MM), k0 = at(o.x, o.z); if (k0 < 0 || lab[k0] !== it.id && who(o.x, o.z) !== it) continue;
        // (the search bridges the ends of walls on a line beside the wall itself: masonry right before or behind it — no opening)
        const ym = (o.y0 + (o.y1 ?? o.y0 + 1000 * MM)) / 2; if ([-7, -5, -3, -1, 1, 3, 5, 7].some((d) => { const x = o.x + s * d * 100 * MM, z = o.z + c * d * 100 * MM; return units.some((b) => ym > b.bot - 12 * MM && ym < b.top + 12 * MM && Math.abs((x - b.x) * b.ux + (z - b.z) * b.uz) < b.hl + 12 * MM && Math.abs(-(x - b.x) * b.uz + (z - b.z) * b.ux) < b.hw); })) continue;
        const o1 = k1 < 0 || !!m[1][k1], o2 = k2 < 0 || !!m[1][k2]; if (o1 === o2) continue; const w = o.w > 50 ? o.w * MM : o.w; if (it.wins.some((q) => Math.hypot(q.x - o.x, q.z - o.z) < w / 2 + 300 * MM && q.y + (q.h || 2000) * MM > o.y0 && q.y < o.y0 + 2300 * MM)) continue; it.holes++; (it.gaps ||= []).push({ ...o, line: null, yaw: (o.yaw || 0) + (o1 ? 0 : Math.PI) }); } }
    it.gate = it.wins.some(isGate); it.door = it.wins.some(isDoor); it.win = it.wins.filter((w) => !isDoor(w)).length;
  }
  for (const it of items) {
    const f = it.floors[0]?.area || 0; it.storeys = Math.max(1, it.floors.filter((q, i) => !i || q.area >= 0.4 * f).length); it.villa = it.storeys === 2 && f >= 90;
    it.lack = it.empty || !it.floors.length ? ['walls'] : []; if (!(it.roof >= 0.9)) it.lack.push('roof'); if (!it.door) it.lack.push('door'); if (it.holes || (!it.win && !it.gate && it.area > 30)) it.lack.push('open');
    it.ok = !it.lack.length && it.area >= 2; const plan = it.area || it.shut || it.slab || 0;   // (no roof yet: by its walls, no walls yet: by its slab — a house, not an outbuilding)
    it.kind = it.gate && plan <= 70 && it.storeys === 1 ? 'garage' : plan < 25 && it.storeys === 1 ? 'shed' : 'house';
    it.sum = (o) => Object.values(o).reduce((a, b) => a + b, 0); it.matSum = it.sum(it.mat); it.workSum = it.sum(it.work); it.cost = it.matSum + it.workSum; delete it.sum; it.wins = it.wins.length; for (const k of ['units', 'cols', 'slabs', 'cells']) delete it[k];
  }
  // (the biggest finished one first; what is only a hole in the ground is none)
  const L1 = items.filter((q) => q.cost > 60).sort((a, b) => b.ok - a.ok || b.area - a.area || b.cost - a.cost); return { items: L1, mat: L1.reduce((s, q) => s + q.matSum, 0), work: L1.reduce((s, q) => s + q.workSum, 0) };
}
