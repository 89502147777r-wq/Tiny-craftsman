import { yardOf } from './yardValue.js';
import { buildingsOf } from './homeValue.js';
import { MODEL_SCALE, M_SAND, M_G5, M_G20 } from '../config.js';
import { contains, isClosed } from '../world/outlines.js';
import { findHouse } from '../tools/pitchedTool.js';
import { boxOf } from '../tools/freeBrick.js';
import { beltContains } from '../tools/belt.js';
import { done as roofDone, roofArea } from '../world/roof.js';
import { facadeState } from './crewFacade.js';

// Is the house of a level built, and built right (the foreman, 2026-12-22): read off what stands on the plot — the records and the ground —
// whichever way it was built (a slab or a strip foundation, a pitched roof or a flat one), never off what the player pressed.
// A stage: { ok, k (0…1 how far) }; a rule of quality: true — kept, false — broken (counted once the next stage has closed it), null — not yet.
const S = MODEL_SCALE, MM = 1 / 1000 / S;
const area = (o) => (o.kind === 'rect' ? (o.x1 - o.x0) * (o.z1 - o.z0) : Math.abs((o.pts || []).reduce((a, [x, z], i, L) => { const [X, Z] = L[(i + 1) % L.length]; return a + x * Z - X * z; }, 0)) / 2) * S * S;
const ring = (o) => o.kind === 'rect' || isClosed(o);

// the ground under an outline: shares of its cells
function ground(app, o) {
  const t = app.terrain, xs = o.kind === 'rect' ? [o.x0, o.x1] : o.pts.map((p) => p[0]), zs = o.kind === 'rect' ? [o.z0, o.z1] : o.pts.map((p) => p[1]), pad = (o.width || 0) / 2, strip = o.kind !== 'rect';
  const x0 = Math.min(...xs) - pad, x1 = Math.max(...xs) + pad, z0 = Math.min(...zs) - pad, z1 = Math.max(...zs) + pad, L = t.lH.length / t.nat.length, st = 60 * MM;
  let n = 0, dug = 0, bed = 0, conc = 0, vol = 0, comp = 0, cn = 0;
  for (let z = z0 + 90 * MM; z < z1; z += st) for (let x = x0 + 90 * MM; x < x1; x += st) {
    if (!contains(o, x, z) || !t.inside(x, z)) continue;
    const i = t.index(x, z); n++;
    if (t.orig[i] - t.nat[i] >= (strip ? 380 : 230) * MM) dug++;
    let h = 0; for (let k = 0; k < t.lN[i]; k++) { const m = t.lM[i * L + k]; if (m === M_SAND || m === M_G5 || m === M_G20) h += t.lH[i * L + k]; }
    if (h >= (strip ? 70 : 110) * MM) { bed++; comp += t.comp[i]; cn++; }
    if (t.conc[i] >= (strip ? 380 : 180) * MM) conc++; vol += t.conc[i];
  }
  return n ? { o, strip, n, dug: dug / n, bed: bed / n, conc: conc / n, poured: vol / n > 20 * MM, comp: cn ? comp / cn : 0 } : null;
}

// (final: the house is sold as it stands, unfinished — whatever is covered by the next work already counts, however little of that there is)
export function check(app, need, final = false) {
  const O = app.objects, out = {}, q = {}, clampk = (v) => Math.max(0, Math.min(1, v));
  // 1 — set out: a closed outline of the house's size
  const outs = O.all('outline').filter((o) => !o.pool && ring(o) && area(o) >= need.area[0] * 0.95 && area(o) <= need.area[1] * 1.25);
  const any = O.all('outline').some((o) => !o.pool);
  out.mark = { ok: outs.length > 0, k: outs.length ? 1 : any ? 0.3 : 0 };
  // 2, 3 — the pit with its bed (a strip foundation stands on the ground itself), the concrete
  const G = outs.map((o) => ground(app, o)).filter(Boolean).sort((a, b) => b.conc - a.conc || b.dug - a.dug)[0] || null;
  const earth = G ? (G.strip ? G.dug : Math.min(G.dug, G.bed) * 0.6 + (G.dug + G.bed) * 0.2) : 0;
  out.earth = { ok: !!G && (G.conc >= 0.93 || (G.dug >= 0.9 && (G.strip || G.bed >= 0.9))), k: G?.conc >= 0.93 ? 1 : clampk(earth) };
  out.found = { ok: !!G && G.conc >= 0.93, k: clampk((G?.conc || 0) / 0.93) };
  if (G) {
    const cage = O.all('cage').some((c) => c.outlineId === G.o.id) || O.all('mesh').length > 1;
    q.rebar = cage ? true : G.poured ? false : null;
    // (a strip with a bed of gravel under it too, 441; with none — it stands on the ground itself)
    if (!G.strip || G.bed >= 0.5) q.compact = G.comp >= 0.8 ? true : G.poured ? false : null;
  }
  // 4 — the walls: closed all round, a storey high
  const units = O.all('unit').filter((u) => u.p && u.s && u.q && u.kind !== 'prop'), B = units.filter((u) => !u.lintel).map(boxOf);
  let H = null; try { H = B.length > 30 ? findHouse(app, null, true) : null; } catch { /* half a wall */ }
  const top = B.length ? Math.max(...B.map((b) => b.top)) : 0, bot = B.length ? Math.min(...B.map((b) => b.bot)) : 0, high = (top - bot) * S;
  const plan = (H?.rects || H?.wings || []).reduce((a, r) => a + 4 * (r.A ?? 0) * (r.B ?? 0), 0) * S * S;
  const closed = !!H && plan >= need.area[0] && (need.own === 'more' || plan <= need.area[1] * 1.3), vol = B.reduce((a, b) => a + 4 * b.hl * b.hw * (b.top - b.bot), 0) * S ** 3, want = need.masonry;
  out.walls = { ok: closed && high >= need.high && vol >= want * 0.75, k: closed && high >= need.high ? clampk(vol / want) : Math.min(0.95, vol / want) };
  out.plan = +plan.toFixed(1);
  const belts = O.all('belt'), slabs = belts.filter((b) => b.kind === 'slab'), rings = belts.filter((b) => !b.kind && !b.lform), caged = (b) => O.all('cage').some((c) => c.beltId === b.id);
  // (a house of storeys: its floors cast, the stairs in — a part of the walls' stage)
  if (need.slabs) { const n = slabs.filter((b) => b.fill >= 0.9).length, st = O.all('stair').filter((r) => r.kind === 'ready' || r.fill >= 0.9).length, k = (Math.min(n, need.slabs) + Math.min(st, need.stairs)) / (need.slabs + need.stairs); out.walls = { ok: out.walls.ok && k >= 1, k: k >= 1 ? out.walls.k : Math.min(0.97, out.walls.k * 0.7 + k * 0.3) }; }
  // 5 — the roof: a pitched one covered, or a flat one with its membrane
  const pr = O.all('proof'), flat = O.all('roof'), STG = ['plate', 'joists', 'ridge', 'frame', 'memb', 'battens', 'cover', 'trim'];
  let rk = 0, rok = false;
  for (const r of pr) { const d = r.done || {}; rok ||= d.cover === true; rk = Math.max(rk, STG.slice(0, 7).filter((s) => d[s] === true || d[s]?.length).length / 7 * (d.cover === true ? 1 : 0.95)); }
  for (const r of flat) { const b = O.get(r.slab); if (!b || !(b.fill >= 0.9)) continue; let f = r.stage >= 4; if (!f) { try { f = roofDone(b, roofArea(b, O.all('unit')), r.memS).full; } catch { /* an old record */ } } rok ||= f; rk = Math.max(rk, f ? 1 : 0.3 + 0.15 * ['vap', 'xps', 'wedge', 'memS'].filter((k) => r[k]?.length).length); }
  if (!pr.length && !flat.length) rk = Math.max(0, ...slabs.map((b) => (b.fill || 0) * 0.3));
  out.roof = { ok: rok, k: clampk(rk) };
  // 6 — the windows and the door
  const wins = O.all('window'), door = wins.filter((w) => String(w.key).startsWith('door') || w.key === 'portal').length + O.all('door').length, win = wins.filter((w) => !/^(door|gar)/.test(String(w.key))).length;
  out.open = { ok: win >= need.windows && door >= 1, k: clampk((Math.min(win, need.windows) + Math.min(door, 1)) / (need.windows + 1)), win, door };

  // (with no project — whatever is built, 436: the buildings read off the plot; the biggest finished one stands for the stages, else the biggest begun)
  if (need.own) { try { out.own = buildingsOf(app); } catch (e) { console.warn('own buildings', e); } }
  const own = need.own === 'only' && out.own?.items[0];
  if (own) {
    out.walls = own.ok || own.floors.length ? { ok: true, k: 1 } : { ok: false, k: Math.min(0.95, out.walls.k) }; out.roof = own.ok || (own.floors.length && own.roof >= 0.9) ? { ok: true, k: 1 } : { ok: false, k: Math.min(0.95, out.roof.k) };
    const o1 = !own.lack.includes('open') && !own.lack.includes('door') && own.floors.length > 0; out.open = { ...out.open, ok: own.ok || o1, k: own.ok || o1 ? 1 : Math.min(0.95, own.wins / Math.max(1, own.wins + own.holes + !own.door)) };
    if (B.length > 10 || out.walls.ok) for (const k of ['mark', 'earth', 'found']) out[k] = { ok: true, k: 1 };
  }
  q.foam = wins.some((w) => w.nofoam) ? false : out.open.ok ? true : null;
  // ---- the rules ----
  if (B.length) {
    // the damp-proof course under the first course
    const low = B.filter((b) => b.bot < bot + 60 * MM), dpc = O.all('dpc').map((d) => { const dx = d.b[0] - d.a[0], dz = d.b[1] - d.a[1], l = Math.hypot(dx, dz) || 1e-9; return { a: d.a, u: [dx / l, dz / l], l, w: d.w * MM / 2 }; });
    const dry = low.filter((b) => dpc.some((d) => { const x = b.x - d.a[0], z = b.z - d.a[1], t = x * d.u[0] + z * d.u[1]; return t > -b.hl && t < d.l + b.hl && Math.abs(-x * d.u[1] + z * d.u[0]) < d.w; })).length / Math.max(1, low.length);
    q.dpc = dry >= 0.85 ? true : low.length > (final ? 0 : 10) && (final || high > 0.6) ? false : null;
    // the walls on the bare ground (no concrete, no beam under them)
    const t = app.terrain, held = low.filter((b) => t.inside(b.x, b.z) && (t.conc[t.index(b.x, b.z)] > 120 * MM || belts.some((c) => c.top + c.H < b.bot + 60 * MM && beltContains(c, b.x, b.z)))).length / Math.max(1, low.length); if ((final || (own && out.walls.ok)) && low.length) q.base = held >= 0.7 ? true : false;
    // the bond: no joint over a joint
    const rows = new Map(); for (const b of B) { const k = Math.round(b.bot / (20 * MM)); (rows.get(k) || rows.set(k, []).get(k)).push(b); }
    let j = 0, bad = 0; const ks = [...rows.keys()].sort((a, b) => a - b), ends = (b) => [-1, 1].map((s) => [b.x + b.ux * b.hl * s, b.z + b.uz * b.hl * s]);
    for (let i = 1; i < ks.length; i++) { const dn = rows.get(ks[i - 1]); if (ks[i] - ks[i - 1] > 20) continue; const cell = new Map(), g = 0.4 / S, key = (x, z) => Math.round(x / g) * 8192 + Math.round(z / g); for (const b of dn) { const k = key(b.x, b.z); (cell.get(k) || cell.set(k, []).get(k)).push(b); }
      for (const b of rows.get(ks[i])) for (const [x, z] of ends(b)) {
        const nb = []; for (let u = -1; u < 2; u++) for (let v = -1; v < 2; v++) nb.push(...(cell.get(key(x + u * g, z + v * g)) || []));
        // (under this end: is there a block going on either way — or a joint within 80 mm)
        const on = nb.filter((d) => Math.abs((x - d.x) * -d.uz + (z - d.z) * d.ux) < d.hw && Math.abs((x - d.x) * d.ux + (z - d.z) * d.uz) < d.hl + 6 * MM && Math.abs(d.ux * b.ux + d.uz * b.uz) > 0.9); if (!on.length) continue;
        const both = nb.filter((d) => Math.abs(d.ux * b.ux + d.uz * b.uz) > 0.9 && Math.abs((x - d.x) * -d.uz + (z - d.z) * d.ux) < d.hw).length > 1; if (!both) continue;
        j++; if (on.some((d) => Math.abs(Math.abs((x - d.x) * d.ux + (z - d.z) * d.uz) - d.hl) < 75 * MM) && on.length > 1) bad++;
      } }
    q.bond = j < 20 ? null : bad / j <= 0.12 ? (out.walls.ok ? true : null) : high > 1 || final ? false : null; out.bondBad = j ? +(bad / j).toFixed(3) : 0;
    // over every window and door: a lintel, a cast one, the ring beam or a slab right over it — or no masonry there at all
    const over = (w) => { const y = w.y + w.h * MM, x = w.x, z = w.z, near = (b0, b1) => b0 < y + 420 * MM && b1 > y - 60 * MM;
      if (units.some((u) => (u.lintel || u.kind === 'ublock') && (() => { const b = boxOf(u), s = (x - b.x) * b.ux + (z - b.z) * b.uz, t = -(x - b.x) * b.uz + (z - b.z) * b.ux; return near(b.bot, b.top) && Math.abs(s) < b.hl && Math.abs(t) < b.hw + 100 * MM; })())) return true;
      if (belts.some((b) => beltContains(b, x, z) && near(b.top - 30 * MM, b.top + b.H))) return true;
      return !B.some((b) => b.bot > y - 60 * MM && Math.abs((x - b.x) * b.ux + (z - b.z) * b.uz) < b.hl && Math.abs(-(x - b.x) * b.uz + (z - b.z) * b.ux) < b.hw + 60 * MM); };
    const ops = wins.filter((w) => !w.corner && w.w && w.h); q.lintel = !ops.length ? null : ops.every(over) ? (out.open.ok ? true : null) : false;
    // a ring beam, with its cage, under a pitched roof (a slab ties the walls itself)
    const cast = [...slabs, ...rings].filter((b) => b.fill > 0.9), tied = cast.length > 0 && cast.every(caged); q.belt = tied ? true : pr.length || flat.length ? false : null;
    // the membrane under the sheets of a pitched roof
    q.memb = pr.some((r) => r.done?.cover === true) ? pr.every((r) => r.done?.cover !== true || !!r.done?.memb) : null;
  }
  // the facade — not one of the stages: a house is sold without it too, for less (levels.js); q.fmesh: the mesh under its plaster
  if (B.length && app.wallView) { let f = null; try { f = facadeState(app); } catch (e) { console.warn('facade check', e); } out.facade = f || { ok: false, k: 0, area: 0 }; if (f?.q != null) q.fmesh = f.q; } else out.facade = { ok: false, k: 0, area: 0 };
  // (what is begun and not done — and may still be done: a stage another one has closed is not of it; what it lacks is a mistake)
  out.poured = !!G?.poured || B.length > 0 || !!out.own?.items.length; const shut = { mark: out.poured, earth: out.poured, found: B.length > 10 }; out.todo = ['mark', 'earth', 'found', 'walls', 'roof', 'open'].filter((k) => !out[k].ok && !shut[k]);
  try { out.yard = yardOf(app); } catch (e) { console.warn('yard value', e); }
  out.q = q; return out;
}
