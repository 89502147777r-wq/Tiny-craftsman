import * as THREE from 'three';
import { MODEL_SCALE } from '../config.js';
import { LANG } from '../i18n/i18n.js';
import { SEC_CANOPY, SEC_COLS, secNear } from './projects.js';
import { frontDoors } from '../world/houseNumber.js';
import { capGeo, skinOf } from '../world/capping.js';
import { FitJob } from '../tools/fitJob.js';
import { houseOutside } from '../tools/pitchedTool.js';
import { CELL, FACADE, OFF, cellsOf, ck, cutPiece, ext, recOf, runsOf } from '../world/facade.js';

// The facade of a house: which of the walls' faces are the outside of it, how much of them is insulated and finished (levelChecks.js — a
// house with its facade is sold dearer than a bare shell), and the crew that does it (crews.js, the owner 2026-12-22): the insulation all
// round from the starter track up, three days, the dowels, the base coat with its mesh wet on wet a wall at a time from the top down, three days,
// the plaster — a side of the house in one go, floated while it is fresh.
const L = (ru, en) => (LANG === 'en' ? en : ru), S = MODEL_SCALE, M = 1 / S, MM = M / 1000, V = THREE.Vector3;
const MIN = 50 * MM;

// ---- the outside faces: { F, lo, hi: the stretch of it out of doors (a wall going on into the house: its room side is not), want: the cells
// of the finish on the masonry } — cached with the faces themselves (a change of the masonry makes new ones)
const _out = new WeakMap();
export function outsideFaces(app) {
  const faces = app.wallView.facadeFaces(); let q = _out.get(faces); if (q) return q; _out.set(faces, (q = []));
  if (!faces.length) return q; const out = houseOutside(app); if (!out) return q;
  for (const F of faces) {
    if (F.ceil || F.cheek || F.M || F.a1 - F.a0 < 400 * MM || F.y1 - F.y0 < MIN) continue;   // (a reveal, a pier's side: no wall)
    const c = F.P + F.sg * 250 * MM, at = (a) => out(F.ux * a + F.nx * c, F.uz * a + F.nz * c) === true, st = 50 * MM; let lo = null, hi = null;
    for (let a = F.a0 + st / 2; a < F.a1; a += st) if (at(a)) { lo ??= a - st / 2; hi = a + st / 2; }
    if (lo == null || hi - lo < 300 * MM) continue; if (lo - F.a0 < 60 * MM) lo = F.a0; if (F.a1 - hi < 60 * MM) hi = F.a1;
    const want = new Set(); for (const r of cutPiece(F, [lo, F.y0, hi, F.y1], 0)) for (let j = Math.round(r[1] / CELL); (j + 0.5) * CELL < r[3]; j++) for (let i = Math.round(r[0] / CELL); (i + 0.5) * CELL < r[2]; i++) { const a = (i + 0.5) * CELL, y = (j + 0.5) * CELL; if (!F.topAt || y < F.topAt(a)) want.add(ck(i, j)); }
    if (want.size > 20) q.push({ F, lo, hi, want });
  }
  return q;
}
// the reveals of the windows in an outside face (faces of their own, 30 mm boards: facade.js isRev) — done with their wall
const _rev = new WeakMap();
function revealsOf(app, Q) {
  let m = _rev.get(Q); if (m) return m; _rev.set(Q, (m = new Map()));
  for (const R of app.wallView.facadeFaces()) if (R.isRev) {
    const at = (a) => [R.ux * a + R.nx * R.P0, R.uz * a + R.nz * R.P0], ends = [at(R.a0), at(R.a1)];
    const q = Q.find(({ F, lo, hi }) => Math.abs(F.ux * R.ux + F.uz * R.uz) < 0.1 && ends.some(([x, z]) => { const a = x * F.ux + z * F.uz; return Math.abs(x * F.nx + z * F.nz - F.P) < 70 * MM && a > lo && a < hi && F.holes.some((h) => h[4] && Math.min(Math.abs(a - h[0]), Math.abs(a - h[2])) < 60 * MM && Math.min(h[3], R.y1) - Math.max(h[1], R.y0) > 200 * MM); }));
    if (q) (m.get(q) || m.set(q, []).get(q)).push(R);
  }
  return m;
}
const inside = (r, k) => { const i = (k % 60000) - 30000, j = Math.floor(k / 60000) - 30000, a = (i + 0.5) * CELL, y = (j + 0.5) * CELL; return a >= r[0] && a <= r[2] && y >= r[1] && y <= r[3]; };
// how far it is: { ok, k (0…1), area (m²), q: the mesh in the base coat (null: nothing plastered) } — plaster or panels, over the insulation
const _st = new WeakMap();
export function facadeState(app) {
  const Q = outsideFaces(app), recs = app.objects.all('facade'); let all = 0, fin = 0, base = 0, eps = 0, pl = 0, net = 0;
  for (const { F, want } of Q) {
    all += want.size; const r = recOf(recs, F); if (!r || r.bare) continue;
    let c = _st.get(r); if (!c || c.want !== want) {
      c = { want, fin: 0, base: 0, eps: 0, pl: 0, net: 0 }; _st.set(r, c); const P = Object.values(r.pl || {}).map(cellsOf), emb = cellsOf(r.emb), glue = cellsOf(r.glue), slabs = [...(r.pan || []), ...(r.vp || [])], under = [...(r.eps || []), ...(r.mw || [])], own = (s, k) => inside(typeof s[4] === 'number' && s.length !== 5 ? [s[4], s[1], s[5], s[3]] : s, k);
      for (const k of want) { const p = P.some((s) => s.has(k)); if (p) { c.pl++; if (emb.has(k)) c.net++; } const board = under.some((s) => own(s, k)); if (board) c.eps++; if (glue.has(k)) c.base++; if (board && (p || slabs.some((s) => inside(s, k)))) c.fin++; }
    }
    fin += c.fin; base += c.base; eps += c.eps; pl += c.pl; net += c.net;
  }
  if (!all) return { ok: false, k: 0, area: 0, q: null }; const f = (v) => v / all;
  return { ok: f(fin) >= 0.95, k: f(fin) >= 0.95 ? 1 : Math.min(0.97, Math.max(f(fin), 0.35 * f(eps) + 0.3 * f(base) + 0.35 * f(fin))), area: all * (CELL * S) ** 2, q: pl > all * 0.02 ? net >= pl * 0.9 : null };
}

// ---- the crew: the next thing to do, or null ------------------------------------------------------------------------------
const PACE = { eps: 0.2, dow: 0.03, glue: 0.1, mesh: 0.1, emb: 0.1, pl: 0.1, fl: 0.1 };   // s of play a m² (the coats: a stroke 1,2 m high — the tool ≤ 9 m/s)
export function facadeWork(crews, r) {
  const app = crews.app, T = app.wallTool.facade, O = app.objects, Q = outsideFaces(app); if (!Q.length) return null;
  const recs = O.all('facade'), rec = (F) => recOf(O.all('facade'), F), seen = (crews._fd ||= new WeakMap()), known = (F, l, v) => { const m = seen.get(F); return !!m && l in m && m[l] === v; }, note = (F, l, v) => { const m = seen.get(F) || {}; m[l] = v; seen.set(F, m); };
  // (round the house a side at a time, the ground floor first; the insulation from the bottom up)
  const side = ({ F }) => (Math.round(Math.atan2(F.sg * F.nx, F.sg * F.nz) / 0.1) + 63) % 63, order = [...Q].filter(({ F }) => { const e = rec(F); return !e || !(e.bare || e.pan?.length || e.vp?.length || e.mw?.length || e.br?.length); }).sort((a, b) => side(a) - side(b) || a.F.y0 - b.F.y0), down = [...order].sort((a, b) => side(a) - side(b) || b.F.y0 - a.F.y0);   // (the wet coats from the top storey down: they run onto what is under them)
  const foot = Math.min(...order.map(({ F }) => F.y0)), track = ({ F, lo, hi }) => (!F.coatOnly && F.y0 < foot + 60 * MM ? { sp: [lo > F.a0 ? +lo.toFixed(6) : -1e3, hi < F.a1 ? +hi.toFixed(6) : 1e3] } : {});
  const keep = app.settings.facLayer, as = (l, f) => { app.settings.facLayer = l; try { return f(); } finally { app.settings.facLayer = keep; } };
  const say = (ru, en, n) => (order.length > 1 ? `${L(ru, en)}: ${n + 1} ${L('из', 'of')} ${order.length}` : L(ru, en));
  // (a row of town houses: each section its own colour, parted on the middle of the wall between them, its reveals as its wall)
  const row = crews.spec()?.secs ? crews.spec() : null, tex = app.settings.facTex || 'bark', part = (F, a) => (row ? secNear(row, F.ux * a + F.nx * F.P) : 0), tone = (i) => (row ? `${tex}:${SEC_COLS[i % SEC_COLS.length]}` : T.variant);
  // (what was laid, written down in one entry — with the same coat on the reveals of the wall's windows)
  const revs = revealsOf(app, Q), boards = (F, r4) => as('eps', () => T._areaSlots(F, r4).slots), cellsLeft = (F, a, b) => { const e = rec(F), have = cellsOf(e?.glue); return e?.eps?.length ? under(T, F, e, a, b).filter((k) => !have.has(k)) : []; };
  const put = (F, patch) => { const q = rec(F), v = { ux: F.ux, uz: F.uz, sg: F.sg, P: F.P, y0: F.y0, ...(F.isRev ? { rev: 1 } : {}), ...(q || {}), ...patch }; delete v.id; if (q) O.update(q.id, v); else O.add({ type: 'facade', ...v }); };
  const revPatch = (R, l) => {
    const e = rec(R), more = (k, add) => runsOf(new Set([...cellsOf(e[k]), ...add])); if (l === 'eps') { if (e?.eps?.length) return null; const s = boards(R, [R.a0, R.y0, R.a1, R.y1]); return s.length ? { eps: s, bare: false } : null; }
    if (!e?.eps?.length || e.bare || l === 'dow') return null; if (l === 'glue') { const c = cellsLeft(R, R.a0, R.a1); return c.length ? { glue: more('glue', c) } : null; }
    const g = [...cellsOf(e.glue)]; if (!g.length) return null; if (l === 'mesh') { const s = meshStrips(R, R.a0, R.a1, e.mesh || [], g); return s.length ? { mesh: [...(e.mesh || []), ...s] } : null; }
    if (l === 'emb') return { emb: more('emb', g) }; const v = tone(part(R, (R.a0 + R.a1) / 2)); if (l === 'pl') return Object.keys(e.pl || {}).length ? null : { pl: { [v]: e.glue } }; return { fl: { v: e.glue, h: e.fl?.h || [] } };
  };
  const save = (q, l, patch, label, sec = null) => app.journal.act(label, {}, app.clock, () => { put(q.F, patch); for (const R of revs.get(q) || []) { if (sec != null && row && part(R, (R.a0 + R.a1) / 2) !== sec) continue; const v = revPatch(R, l); if (v) put(R, v); } });
  // 1 — the boards, all round (the corners toothed: each wall's ends lie on the next one's; at an inner corner of the house a board's length
  // more is asked for — its rows' first boards have their middles past the corner — and cut at it)
  for (let n = 0; n < order.length; n++) {
    const { F, lo, hi } = order[n], have = rec(F)?.eps; if (known(F, 'eps', have)) continue;
    const slots = as('eps', () => T._areaSlots(F, [lo > F.a0 ? lo - 600 * MM : ext(F, 0)[0], F.y0, hi < F.a1 ? hi + 600 * MM : ext(F, 0)[2], F.y1]).slots).map((s) => { s = [...s]; for (const [i, j] of [[4, 5], [7, 8]]) if (typeof s[i] === 'number') { if (lo > F.a0) s[i] = Math.max(s[i], +lo.toFixed(6)); if (hi < F.a1) s[j] = Math.min(s[j], +hi.toFixed(6)); } return s; }).filter((s) => s[5] - s[4] > 20 * MM);
    if (!slots.length) { note(F, 'eps', have); continue; }
    const k0 = have?.length || 0, own = { hd: 1, ...track(order[n]) }, nd = rec(F)?.nd ?? k0;   // (its boards from this one on: no dowels yet)
    return crews.rain('eps') || [say('Клеят утеплитель', 'Gluing the insulation', n), () => play(crews, order[n], slots, { ...own, nd }, () => { save(order[n], 'eps', { eps: [...(rec(F)?.eps || []), ...slots], bare: false, nd, ...own }, 'crew-facade-eps'); note(F, 'eps', rec(F).eps); })];
  }
  // (three days on the glue, then the dowels — through boards that hold)
  const noMesh = r.bad.includes('fmesh'), days = (say2) => crews.days(say2);
  for (let n = 0; n < order.length; n++) {
    const { F } = order[n], e = rec(F); if (e?.nd == null || !e.eps?.length) continue;
    return crews.rain('drill') || [say('Ставят дюбели', 'Setting the dowels', n), () => { if (!order.some((q) => { const v = rec(q.F); return v?.eps?.length && v.nd == null; })) days(L('Прошло три дня: клей под утеплителем схватился', 'Three days later: the glue under the boards has set')); run(crews, order[n], Math.max(0.6, area2(order[n].want.size) * PACE.dow), (u) => ({ layer: 'dow', dow: u }), 'fit-drill', () => save(order[n], 'dow', { nd: null }, 'crew-facade-dowels')); }];
  }
  // 2 — the base coat of a wall: the glue, the mesh rolled down into it, pressed in
  for (let n = 0; n < down.length; n++) {
    const { F, lo, hi } = down[n], e = rec(F); if (!e?.eps?.length) continue;
    if (!known(F, 'glue', e.glue)) {
      const have = cellsOf(e.glue), cells = under(T, F, e, lo, hi).filter((k) => !have.has(k));
      if (cells.length * CELL * CELL * S * S < 0.05) note(F, 'glue', e.glue);
      else return crews.rain('glue') || [say('Базовый слой клея', 'The base coat', n), () => coat(crews, down[n], 'glue', cells, () => { save(down[n], 'glue', { glue: runsOf(new Set([...have, ...cells])) }, 'crew-facade-glue'); note(F, 'glue', rec(F).glue); })];
    }
    if (noMesh) continue; const glue = cellsOf(e.glue), emb = cellsOf(e.emb), left = [...glue].filter((k) => !emb.has(k)); if (left.length * CELL * CELL * S * S < 0.05) continue;
    const strips = meshStrips(F, lo, hi, e.mesh || [], left);
    if (strips.length) return crews.rain('glue', true) || [say('Раскатывают сетку по клею', 'Rolling the mesh out on the glue', n), () => unroll(crews, down[n], strips, () => save(down[n], 'mesh', { mesh: [...(rec(F).mesh || []), ...strips] }, 'crew-facade-mesh'))];
    return crews.rain('glue', true) || [say('Вдавливают сетку в клей', 'Pressing the mesh in', n), () => coat(crews, down[n], 'emb', left, () => save(down[n], 'emb', { emb: runsOf(new Set([...emb, ...left])) }, 'crew-facade-emb'))];
  }
  // 3 — the plaster: all of a side of the house in one go, storey after storey from the top (no cold joint at the slab), floated after it the same way
  // (447, the realist: two colours side by side — every other section first, a day, then the ones between; masking tape on the line, off while it is fresh)
  const secs = row ? [...row.secs.keys()].sort((a, b) => (a % 2) - (b % 2) || a - b) : [0], sides = [...new Set(down.map(side))], tapes = (crews._tapes ||= new Map()), begun = (i) => O.all('facade').some((e) => cellsOf(e.pl?.[tone(i)]).size);
  for (const sec of secs) for (const sd of sides) for (const step of ['tape', 'pl', 'fl', 'off']) for (let n = 0; n < down.length; n++) {
    if (side(down[n]) !== sd) continue; const { F } = down[n], e = rec(F); if (!e?.glue?.length) continue;
    if (step === 'tape' || step === 'off') {
      const key = `${sec}|${sd}`, on1 = tapes.get(key); if (!row || n !== down.findIndex((q) => side(q) === sd)) continue;
      if (step === 'off') { if (on1) return [L('Снимают малярную ленту', 'Pulling the masking tape off'), () => tapeJob(crews, down[n], on1, true, () => { app.scene.remove(on1); tapes.delete(key); })]; continue; }
      const mine = (k, G) => part(G, ((k % 60000) - 30000 + 0.5) * CELL) === sec, bare = down.filter((q) => side(q) === sd).some((q) => { const v = rec(q.F), have = new Set(Object.values(v?.pl || {}).flatMap((s) => [...cellsOf(s)])); return [...cellsOf(noMesh ? v?.glue : v?.emb)].some((k) => mine(k, q.F) && !have.has(k)); });
      const fresh = down.filter((q) => side(q) === sd).every((q) => ![...cellsOf(rec(q.F)?.pl?.[tone(sec)])].some((k) => mine(k, q.F))), G = !on1 && bare && fresh ? tapesFor(row, sec, down.filter((q) => side(q) === sd).map((q) => q.F)) : null; if (!G) continue;
      return crews.rain('glue') || [L('Клеят малярную ленту по границе цветов', 'Masking tape along the line between the colours'), () => {
        if (!begun(sec) && sec % 2 && secs.some((i) => i % 2 === 0 && begun(i))) crews.wait(1, L('Прошли сутки: соседняя штукатурка схватилась', 'A day later: the plaster beside it has set')); else if (!recs.some((q) => Object.keys(q.pl || {}).length)) days(L('Прошло три дня: базовый слой высох', 'Three days later: the base coat is dry'));
        app.scene.add(G); tapes.set(key, G); tapeJob(crews, down[n], G, false, () => {}); }];
    }
    const on = new Set(Object.values(e.pl || {}).flatMap((s) => [...cellsOf(s)])), v = tone(sec), mine = (k) => !row || part(F, ((k % 60000) - 30000 + 0.5) * CELL) === sec;
    if (step === 'pl') {
      const left = [...cellsOf(noMesh ? e.glue : e.emb)].filter((k) => !on.has(k) && mine(k)); if (left.length * CELL * CELL * S * S < 0.05) continue;
      return crews.rain('glue', down.some((q) => side(q) === sd && Object.keys(rec(q.F)?.pl || {}).length)) || [say('Наносят штукатурку', 'Putting the plaster on', n), () => { if (!tapes.size && !recs.some((q) => Object.keys(q.pl || {}).length)) days(L('Прошло три дня: базовый слой высох', 'Three days later: the base coat is dry')); coat(crews, down[n], 'pl', left, () => { const q = rec(F); save(down[n], 'pl', { pl: { ...(q.pl || {}), [v]: runsOf(new Set([...cellsOf(q.pl?.[v]), ...left])) } }, 'crew-facade-plaster', sec); }, v); }];
    }
    const fl = new Set([...cellsOf(e.fl?.v), ...cellsOf(e.fl?.h)]), wet = [...on].filter((k) => !fl.has(k) && mine(k)); if (wet.length * CELL * CELL * S * S < 0.05) continue;
    return crews.rain('glue', true) || [say('Затирают фактуру', 'Floating the texture', n), () => coat(crews, down[n], 'fl', wet, () => { const q = rec(F); save(down[n], 'fl', { fl: { v: runsOf(new Set([...cellsOf(q.fl?.v), ...wet])), h: q.fl?.h || [] } }, 'crew-facade-float', sec); })];
  }
  // (the parapet's cap over the whole of the facade: its narrow one came down on the masonry before the insulation — capping.js)
  const caps = app.wallView.roofs.children.map((g) => g.children.find((o) => o.userData.cap)).filter((m) => { const v = m && O.get(m.userData.uOwner); return v && !v.capW && m.userData.cap.pieces.some((q) => skinOf(app, q)); });
  if (caps.length) return [L('Ставят широкую крышку парапета', 'Fitting the wider parapet cap'), () => capJob(crews, caps)];
  // 4 — the row: over each door its canopy, beside it its number, the plaster dry (screwed on over it, on spacers through the insulation)
  if (row) {
    const X = app.wallTool.ext, doors = frontDoors(app).sort((a, b) => b.x - a.x), dry = () => { if (!O.all('canopy').length && !O.all('number').length) days(L('Прошло три дня: штукатурка высохла', 'Three days later: the plaster is dry')); }, of = (q) => `: ${q + 1} ${L('из', 'of')} ${doors.length}`;
    for (const [q, d] of doors.entries()) {
      if (!X.hung('canopy', d)) return crews.rain('drill') || [L('Вешают козырёк', 'Hanging a canopy') + of(q), () => { dry(); X.hangCanopy(d, SEC_CANOPY, true); }];
      if (!X.hung('number', d) && !(crews._noNum ||= new Set()).has(d.id)) return crews.rain('drill') || [L('Вешают номер дома', 'Putting up a house number') + of(q), () => { dry(); if (!X.hangNumber(d, true)) crews._noNum.add(d.id); }];
    }
  }
  return null;
}
// the cells of a face over the insulation (its own boards, the ends of the next walls' boards round its corners)
function under(T, F, e, lo, hi) {
  const x = ext(F, OFF.fin), a0 = lo > F.a0 ? lo : x[0], a1 = hi < F.a1 ? hi : x[2], out = [], bs = T._eps(F, e), ok = new Set();
  for (const r of cutPiece(F, [a0, F.y0, a1, F.y1], OFF.fin)) for (let j = Math.floor(r[1] / CELL + 1e-6); j * CELL < r[3] - 1e-7; j++) for (let i = Math.floor(r[0] / CELL + 1e-6); i * CELL < r[2] - 1e-7; i++) {
    const k = ck(i, j); if (ok.has(k)) continue; const a = Math.max(r[0], Math.min(r[2], (i + 0.5) * CELL)), y = Math.max(r[1], Math.min(r[3], (j + 0.5) * CELL)); if (F.topAt && y - CELL / 2 > F.topAt(a)) continue;
    // (a cell a corner's run-on or an edge only touches: with the board beside it)
    if (bs.some((b) => a >= b[0] - 10 * MM && a <= b[2] + 10 * MM && y >= b[1] - 10 * MM && y <= b[3] + 10 * MM)) { ok.add(k); out.push(k); }
  }
  return out;
}
// the mesh over the cells: a wall — lengths 1 m wide hung from the top, 100 over each other; a band lower than a metre — along it
function meshStrips(F, lo, hi, have, cells) {
  const out = [], bands = []; const js = [...new Set(cells.map((k) => Math.floor(k / 60000) - 30000))].sort((a, b) => a - b), W = FACADE.meshW * MM, step = W - FACADE.meshLap * MM, fix = (r) => r.map((v) => +v.toFixed(6));
  for (const j of js) { const b = bands.at(-1); if (b && j - b[1] <= 2) b[1] = j; else bands.push([j, j]); }
  const x = ext(F, OFF.loose), a0 = lo > F.a0 ? lo : x[0], a1 = hi < F.a1 ? hi : x[2];
  for (const [j0, j1] of bands) {
    const y0 = Math.max(F.y0, j0 * CELL), y1 = Math.min(F.y1, (j1 + 1) * CELL);
    if (y1 - y0 <= W) { out.push(fix([a0, y0, a1, y1])); continue; }
    for (let a = a0; a < a1 - FACADE.meshLap * MM; a += step) { const b = Math.min(a1, a + W), top = F.topAt ? Math.min(y1, Math.max(F.topAt(a), F.topAt(b), ...F.top.filter(([p]) => p > a && p < b).map(([, y]) => y))) : y1; if (top - y0 > MIN) out.push(fix([a, y0, b, top])); }
  }
  return out.filter((r) => !have.some((q) => q[0] <= r[0] + MM && q[1] <= r[1] + MM && q[2] >= r[2] - MM && q[3] >= r[3] - MM));
}
// the tape of a section on one side of the house: on its neighbours' side of the line, from the plinth to the cap; null — the side has no such line
function tapesFor(p, sec, Fs) {
  const F = Fs.find((f) => Math.abs(f.ux) > 0.99); if (!F) return null; const y0 = Math.min(...Fs.map((f) => f.y0)), y1 = Math.max(...Fs.map((f) => f.y1)), G = new THREE.Group(), [l, r] = p.secs[sec], w = 50 * MM, c = F.P + F.sg * (OFF.fin + 1.5 * MM), m = new THREE.MeshStandardMaterial({ color: 0x2f6fb4, roughness: 0.8 });
  for (const [x, s] of [[l, -1], [r, 1]]) { if (!p.secs.some((q) => Math.abs((s > 0 ? q[0] : q[1]) - x) < 0.01)) continue; const g = new THREE.BoxGeometry(w, y1 - y0, 0.4 * MM).translate(0, -(y1 - y0) / 2, 0), t = new THREE.Mesh(g, m), X = (p.cx + x) * M + s * w / 2; t.position.set(X, y1, F.nz * c); t.receiveShadow = true; G.add(t); }
  return G.children.length ? G : null;
}
function tapeJob(crews, q, G, off, commit) {
  const app = crews.app; look(crews, q); app.sfx?.play?.('fabric', { vol: 0.35 });
  new FitJob(app, { steps: [[1.4, (u) => { const k = Math.max(0.001, off ? 1 - u : u); for (const t of G.children) t.scale.y = k; }]], commit });   // (stuck from the top down, pulled off from the bottom up)
}
// the cap's pieces one after another round the house, each let down 200 mm onto the parapet
function capJob(crews, caps) {
  const app = crews.app, O = app.objects, all = [], G = new THREE.Group(), W = app.wallView;
  const sets = caps.map((m) => { const { pieces, free } = m.userData.cap, s = { m, pieces, free, skins: pieces.map((q) => skinOf(app, q)), on: new Set(), rest: new THREE.Mesh(new THREE.BufferGeometry(), m.material), fall: new THREE.Mesh(new THREE.BufferGeometry(), m.material) }; for (const o of [s.rest, s.fall]) { o.castShadow = o.receiveShadow = true; G.add(o); } pieces.forEach((q, i) => { if (s.skins[i]) all.push([s, i, (q[0] + q[2]) / 2, (q[1] + q[3]) / 2]); }); return s; });
  const cx = all.reduce((a, q) => a + q[2], 0) / all.length, cz = all.reduce((a, q) => a + q[3], 0) / all.length; all.sort((a, b) => Math.atan2(a[3] - cz, a[2] - cx) - Math.atan2(b[3] - cz, b[2] - cx));
  const geo = (o, g) => { o.geometry.dispose(); o.geometry = g || new THREE.BufferGeometry(); o.visible = !!g; }, draw = (s, i = -1) => geo(s.rest, capGeo(s.pieces, s.pieces.map((_, k) => (s.on.has(k) ? s.skins[k] : null)), s.free, new Set(s.pieces.map((_, k) => k).filter((k) => k !== i))));
  for (const s of sets) { s.m.visible = false; draw(s); } let cur = -1;
  const g = app.rig.goal; if (performance.now() - crews.touchT > 4000) g.pitch = 0.6;
  new FitJob(app, { parts: [G], steps: all.map(([s, i], n) => [0.25, (u) => {
    if (cur !== n) { cur = n; draw(s, i); s.on.add(i); geo(s.fall, capGeo(s.pieces, s.skins, s.free, new Set([i]))); app.sfx?.play?.('tile', { vol: 0.5, gap: 0.2 }); }
    s.fall.position.y = 200 * MM * (1 - u) * (1 - u); if (u >= 1) { draw(s); s.fall.visible = false; }
  }]), cleanup: () => { for (const s of sets) s.m.visible = true; }, commit: () => { app.journal.act('crew-cap', {}, app.clock, () => { for (const s of sets) O.update(s.m.userData.uOwner, { capW: 1 }); }); W._buildRoofs(); } });
}
// ---- played out: a few pieces / a patch at a time (each step redraws only this face) --------------------------------------------
const area2 = (n) => n * (CELL * S) ** 2;
function look(crews, { F }) {
  if (performance.now() - crews.touchT < 4000) return; const g = crews.app.rig.goal, to = Math.atan2(F.sg * F.nx, F.sg * F.nz) + 0.45, p = crews.app.levels && crews.spec();
  g.yaw += Math.atan2(Math.sin(to - g.yaw), Math.cos(to - g.yaw)); g.pitch = 0.3; if (p && p.storeys > 1) g.target.y = Math.max(1.2 * M, (F.y0 + F.y1) / 2 - 0.4 * M);
}
// live(u): the face at u of the work — drawn anew ~15 times a second; each(u, dt): what moves in between (the tool), every frame
function run(crews, q, secs, live, snd, commit, each = null) {
  const app = crews.app, T = app.wallTool.facade; look(crews, q); let last = -1, u0 = 0; const frames = Math.max(2, Math.round(secs * 15));
  new FitJob(app, { steps: [[secs, (u) => { const f = Math.min(frames, Math.floor(u * frames + 1e-6)); if (f !== last) { last = f; T._live(q.F, live(f / frames)); app.sfx?.play?.(snd, { vol: 0.5, gap: 0.25 }); } each?.(u, (u - u0) * secs); u0 = u; }]], cleanup: () => T._live(null), commit });
}
const soft = (u) => u * u * (3 - 2 * u), hold = (u) => Math.max(0, Math.min(1, u));
// (the boards, one after another along the rows: each comes from 70 mm off and is pressed on in ~0,17 s)
function play(crews, q, slots, own, commit) {
  const n = slots.length, secs = Math.max(0.4, area2(q.want.size) * PACE.eps, n * 0.09), w = Math.max(1, 0.17 * n / secs);
  run(crews, q, secs, (u) => { const at = u * (n + w), on = Math.min(n, Math.max(0, Math.floor(at - w + 1e-6))), come = []; for (let i = on; i < Math.min(n, at); i++) come.push([slots[i], 70 * MM * (1 - soft(hold((at - i) / w)))]); return { layer: 'eps', extra: slots.slice(0, on), come, with: own }; }, 'plank', commit);
}
// (the mesh: three lengths at a time, each roll let down the wall — ~3 m/s; a low band — along it)
function unroll(crews, q, strips, commit) {
  const n = strips.length, G = Math.min(3, n), area = strips.reduce((a, r) => a + (r[2] - r[0]) * (r[3] - r[1]), 0) * S * S;
  run(crews, q, Math.max(0.7, area * PACE.mesh * (n + G - 1) / n), (u) => { const at = u * (n + G - 1), full = [], rolls = []; strips.forEach((r, i) => { const k = hold((at - i) / G); if (k >= 1) full.push(r); else if (k > 0) { const vert = r[3] - r[1] >= r[2] - r[0] || r[2] - r[0] <= 1.01 * M, end = vert ? r[3] - (r[3] - r[1]) * k : r[0] + (r[2] - r[0]) * k; rolls.push({ rect: vert ? [r[0], end, r[2], r[3]] : [r[0], r[1], end, r[3]], vert, end }); } }); return { layer: 'mesh', extra: full, rolls }; }, 'fabric', commit);
}
// (the coats from the top down, in strokes 1,2 m high, to and fro; the tool goes on by itself every frame, up and down the stroke, ≤ 10 m/s)
function coat(crews, q, layer, cells, commit, variant = null) {
  const H = 24, at = (k) => [(k % 60000) - 30000, Math.floor(k / 60000) - 30000], key = new Map(cells.map((k) => { const [i, j] = at(k), b = Math.floor(j / H); return [k, [b, (b % 2 ? i : -i), j]]; })), list = [...cells].sort((p, o) => { const a = key.get(p), b = key.get(o); return b[0] - a[0] || a[1] - b[1] || a[2] - b[2]; });
  const secs = Math.max(0.7, area2(cells.length) * PACE[layer]), kind = layer === 'fl' ? 'float' : 'spatula', js = new Map(), tool = { kind, a: 0, y: 0 }; let p = null;   // (tool: one object, moved on — the coat drawn anew a moment later finds it where it is by then, not a frame back)
  for (const k of cells) { const [, j] = at(k), b = Math.floor(j / H), v = js.get(b); if (v) { v[0] = Math.min(v[0], j); v[1] = Math.max(v[1], j + 1); } else js.set(b, [j, j + 1]); }
  const goal = (u) => { const [i, j] = at(list[Math.min(list.length - 1, Math.floor(u * list.length))]), [y0, y1] = js.get(Math.floor(j / H)), h = (y1 - y0) * CELL, m = Math.min(h / 2, 0.15 * M); return [i * CELL, y0 * CELL + m + (h - 2 * m) * (0.5 + 0.5 * Math.sin(u * secs * 9))]; };
  [tool.a, tool.y] = p = goal(0);
  run(crews, q, secs, (u) => ({ layer, cells: list.slice(0, Math.ceil(list.length * u)), variant, dir: 'v', ...(u < 1 && !crews.fast ? { tool } : {}) }), layer === 'emb' ? 'trowel' : 'plaster', commit, (u, dt) => {
    const g = goal(u), d = Math.hypot(g[0] - p[0], g[1] - p[1]), k = d > 1e-9 ? Math.min(1, 10 * M * Math.max(dt, 0) / d) : 1; [tool.a, tool.y] = p = [p[0] + (g[0] - p[0]) * k, p[1] + (g[1] - p[1]) * k];
    crews.app.wallView.facades?.children.find((c) => c.userData.fac?.live)?.traverse((c) => { if (c.userData.hand) c.userData.to(p[0], p[1]); });
  });
}
