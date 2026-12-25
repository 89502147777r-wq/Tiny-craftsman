import * as THREE from 'three';
import { MODEL_SCALE, M_SAND, M_G5, M_G20 } from '../config.js';
import { LANG } from '../i18n/i18n.js';
import { FitJob, ease } from '../tools/fitJob.js';
import { membRoll } from '../tools/membRoll.js';
import { crewDig } from './crewDig.js';
import { facadeWork } from './crewFacade.js';
import { digPit, bedPit } from '../tools/pitJob.js';
import { findBelt, beltStuds, beltCage, boardsOf, BeltChannel, toFrame, toWorld } from '../tools/belt.js';
import { findHouse, buildingAt } from '../tools/pitchedTool.js';
import { windowFits } from '../world/windows.js';
import { wingShape, planes, frameOf, membRows } from '../world/pitched.js';
import { pegsFor, bays2, pegXZ, railRows } from '../world/fence2.js';
import { aacTint, homeOf, glueOf } from '../world/aacLook.js';
import { newBlind, planOf, cellList, runsOf, leftOf } from '../world/blind.js';
import { housePieces, courses, floorsOf, WALL, ROW } from './clientHouse.js';
import { findSlab, slabCage, slabHole, slabMinus, isSlab } from '../tools/slab.js';
import { beltContains } from '../tools/belt.js';
import { uStrength } from '../tools/lintels.js';
import { roofArea, parapetLines, ROOF } from '../world/roof.js';
import { PALLETS } from './budget.js';
import { bayWay, tongue, pokes, poked, ruleAt, streamAt } from './pourWay.js';
import { projectOf, footOf, facadeOf, secOf } from './projects.js';
import { plansOf, bareRects, bareStrips, digRoom } from './ownPlan.js';
import { stripStep, stripSoil, stripLeft, STRIP_K } from './crewStrip.js';
import { squareStrip } from '../world/groundFloor.js';
import { bbox } from '../world/outlines.js';
import { doorFits } from '../world/doors.js';
import { siteOf, endsOf } from './jobs.js';
import { GATE } from '../world/street.js';
import { yardWork, yardLook, fencePlan, clearFence, optOf, gateOf, YARD_STEPS } from './crewYard.js';

// The crews for hire (the owner, 2026-12-22: «игра из симуляции строителя превращается в симуляцию менеджера: инвестировал деньги,
// а получил больше»; two levels of them; «работа идёт на глазах»): the concrete men (the foundation from the dig to the boards off), the
// masons (to the ring beam), the roofers, the window fitters, the fencers. A crew does what is missing — read off the plot every time, so it
// goes on after a reload, after an undo, after the player's own hands: the next piece of work is one action (a journal entry, its materials
// paid in it), played out piece by piece by the game's own tools. Its wage — agreed and paid beforehand, a record apart from the journal
// (wage). A cheap crew forgets things (bad): what it forgot the checks find, and the buyer after them.
const L = (ru, en) => (LANG === 'en' ? en : ru), S = MODEL_SCALE, M = 1 / S, MM = M / 1000, V = THREE.Vector3, UP = new V(0, 1, 0);
export const CREWS = {
  concrete: { name: ['Бетонщики', 'Concrete crew'], job: ['Фундамент под ключ: земля, подушка, доски, арматура, бетон', 'The whole foundation: the dig, the bed, the boards, the rebar, the concrete'], rate: [28, 45], bad: ['compact', 'rebar'], pic: 'concrete' },
  mason: { name: ['Каменщики', 'Masons'], job: ['Стены по проекту: гидроизоляция, кладка, перемычки, армопояс', 'The walls by the project: the damp course, the blocks, the lintels, the ring beam'], rate: [45, 72], bad: ['dpc', 'bond', 'lintel', 'belt'], pic: 'mason' },
  roof: { name: ['Кровельщики', 'Roofers'], job: ['Крыша целиком: от мауэрлата до конька', 'The whole roof: from the wall plate to the ridge'], rate: [17, 27], bad: ['memb'], pic: 'roof' },
  window: { name: ['Оконщики', 'Window fitters'], job: ['Окна и двери во все проёмы', 'Windows and doors in every opening'], rate: [56, 90], bad: ['foam'], pic: 'window' },
  facade: { name: ['Фасадчики', 'Facade crew'], job: ['Фасад под ключ: утеплитель, сетка в клею, штукатурка', 'The whole facade: the insulation, the mesh in its base coat, the plaster'], rate: [17, 27], bad: ['fmesh'], pic: 'facade' },
  fence: { name: ['Заборщики', 'Fencers'], job: ['Забор под ключ: столбы, бетон, заполнение, калитка', 'The whole fence: the posts, the concrete, the infill, the wicket'], rate: [24, 38], bad: ['thin', 'hinge'], pic: 'fence' },
  pool: { name: ['Бассейнщики', 'Pool builders'], job: ['Бассейн под ключ: котлован, чаша, гидроизоляция, мозаика, вода, терраса', 'The whole pool: the pit, the bowl, the waterproofing, the mosaic, the water, the terrace'], rate: [68, 110], bad: ['coat'], pic: 'pool' },
  garden: { name: ['Ландшафтники', 'Landscapers'], job: ['Дорожка к двери, стоянка, газон, деревья, светильники', 'The path to the door, the car\'s stand, the lawn, the trees, the lamps'], rate: [17, 27], bad: ['geo'], pic: 'garden' },
};
const BUILD = ['concrete', 'mason', 'roof', 'window'], STYLES = { gable: 30, hip: 25, mono: 12 };
// (the window for an opening the player has left in his walls: by its size; null — nothing holds the masonry over it, or it fits none)
const winFor = (o, q, B) => {
  if (!o.ok || o.corner) return null; const y0 = Math.min(...B.map((b) => b.bot)), low = o.y0 < y0 + 300 * MM, small = q.storeys === 1 && Math.max(q.area, q.shut) <= 70, fit = (k) => (/^(door|gar)/.test(k) ? !doorFits(k, o.w, o.h) : !windowFits(k, o.w, o.h));
  const key = [low && small && !q.gate && o.w >= 2200 && 'gar1', o.floor && 'floor', o.w <= 1000 && 'pvc1', o.w <= 2000 && 'pvc2', 'pvc3', 'pvc1'].find((k) => k && fit(k)); return key ? { type: 'window', key, col: 'white', w: o.w, h: o.h, t: o.t, x: +o.x.toFixed(5), z: +o.z.toFixed(5), yaw: +o.yaw.toFixed(5), y: +o.y0.toFixed(5), floor: low } : null;
};
const RISK = 1 / 3;   // (a cheap crew: how often it makes a mistake — the owner, 434; a half before)
// (the owner, 2026-12-22: a good crew costs 50–70 % more than a cheap one)
// how much of each crew's work there is in a project: m² of slab, m³ of masonry (a floor over: its deck, bars, concrete — as 0,34 m³ a m²), m² of roof, windows
export const sizeOf = (kind, p) => ({ concrete: p.a * p.b * (p.base === 'strip' ? STRIP_K : 1), mason: courses(p).reduce((s, q) => s + (q.b - q.a) / 1000 * 0.075, 0) + footOf(p) * (floorsOf(p).length - 1) * 0.34, roof: p.roof.style === 'flat' ? footOf(p) * 0.8 : (p.a + 1) * (p.b + 1) - (p.notch ? p.notch.w * p.notch.d : 0), window: p.ops.filter((o) => o.key).length }[kind]);
// (by the stage of the house: the concrete crew's — a third for the pit)
export const wageOf = (p, tier = 1) => { const w = (k) => CREWS[k].rate[tier] * sizeOf(k, p); return { earth: w('concrete') / 3, found: w('concrete') * 2 / 3, walls: w('mason'), roof: w('roof'), open: w('window') }; };
export const wagesOf = (p, tier = 1) => ['concrete', 'mason', 'roof', 'window'].reduce((s, k) => s + CREWS[k].rate[tier] * sizeOf(k, p), 0);
export const facadeWage = (p, tier = 1) => CREWS.facade.rate[tier] * facadeOf(p).area;
export const RENTS = { loader: { name: ['Погрузчик', 'Loader'], usd: 140 }, truck: { name: ['Самосвал', 'Dump truck'], usd: 90 }, excavator: { name: ['Экскаватор', 'Excavator'], usd: 190 }, haul: { name: ['Погрузчик с самосвалом', 'Loader with a dump truck'], usd: 210 } };
const SHIFT = 600;   // s of the game: a shift of a hired machine

// What the rain spoils: why they wait; dry: how wet the base may be (sky.wet: 1 → 0 in 240 s) and what is drying; fresh: how long after the work no
// rain may come on it, s of the clock (220 s = three days) — the realist, 433: concrete 8 h, plaster and coats a day, a thin joint 2–3 h
const BASE = ['Сохнет основание после дождя', 'The base is drying after the rain'], SOIL = ['Сохнет грунт после дождя', 'The ground is drying after the rain'];
export const RAIN = {
  pour: { why: ['бетон не льют — размоет', 'no pouring — it would wash out'], fresh: 25 },
  coat: { why: ['гидроизоляцию по мокрому не кладут', 'no waterproofing on a wet base'], dry: 0.6, say: BASE, fresh: 73 },
  roll: { why: ['гидроизоляцию по мокрому не кладут', 'no waterproofing on a wet base'], dry: 0.8, say: BASE },
  glue: { why: ['клей размоет', 'the glue would wash out'], dry: 0.6, say: BASE, fresh: 73 },
  eps: { why: ['клей размоет', 'the glue would wash out'], dry: 0.6, say: BASE, fresh: 25 },
  mason: { why: ['кладку не ведут — клей размоет', 'no bricklaying — the glue would wash out'], dry: 0.85, say: BASE, fresh: 8 },
  tape: { why: ['лента к мокрому не прилипнет', 'the tape will not stick to a wet wall'], dry: 0.6, say: BASE },
  roof: { why: ['на крыше скользко', 'the roof is slippery'], dry: 0.7, say: ['Сохнет крыша после дождя', 'The roof is drying after the rain'] },
  mud: { why: ['грунт раскисает', 'the ground turns to mud'], dry: 0.6, say: SOIL },
  weld: { why: ['варить нельзя — ударит током', 'no welding — danger of a shock'] },
  drill: { why: ['электроинструмент убрали', 'the power tools are put away'] },
};
export class Crews {
  constructor(app) { this.app = app; this.fast = false; this.t = 0; this.touchT = -1e9; this.freshUntil = -1e9; window.addEventListener('pointerdown', () => { this.touchT = performance.now(); }, { passive: true, capture: true }); }
  get rec() { return this.app.objects.all('crew')[0] || null; }
  // the drawing they work by: the project chosen; a client's garage
  // (437: or a project of the player's own (ownPlan.js), or what he has built by hand — a pit marked out, walls with no roof, openings with no windows; asked
  // for a crew — the first of them it has something to do on. A crew at work keeps to the building it was hired for)
  spec(kind = null) {
    const l = this.app.levels, d = l?.def; if (d?.job === 'garage') { const s = siteOf(d); return { ...s, ops: s.ops.map((o) => ({ ...o, key: 'gar1' })), roof: { style: 'gable' } }; } if (d?.job) return null;
    const r = this.rec; if (r?.hand && (!kind || kind === r.kind)) return r.hand; const P = [projectOf(this.app), ...plansOf(this.app)].filter(Boolean); if (r?.plan && (!kind || kind === r.kind)) return P.find((p) => p.id === r.plan) || null;
    if (!kind || !BUILD.includes(kind)) return P.at(-1) || null;
    const all = [...P, ...this.byHand(kind, P)].map((p) => ({ p, w: this._work(kind, p) })).filter((q) => q.w), some = all.filter((q) => q.w.left > 0.001); return (some.find((q) => !q.w.why) || some[0] || all[0])?.p || null;
  }
  // what stands there by the player's own hands and a crew of this kind could go on with, as a drawing (kept in the crew's record when hired)
  byHand(kind, P) {
    const app = this.app, O = app.objects, l = app.levels, out = []; if (!l?.def || l.def.job) return out; const mine = (x, z) => P.some((p) => Math.abs(x * S - p.cx) < p.a / 2 + 0.3 && Math.abs(z * S - p.cz) < p.b / 2 + 0.3), r2 = (v) => +v.toFixed(3);
    if (kind === 'concrete') { for (const o of bareRects(app)) { const x = (o.x0 + o.x1) / 2, z = (o.z0 + o.z1) / 2, a = (o.x1 - o.x0) * S, b = (o.z1 - o.z0) * S; if (a > 1.5 && b > 1.5 && !mine(x, z)) out.push({ hand: true, key: 'o' + o.id, cx: r2(x * S), cz: r2(z * S), a: r2(a), b: r2(b), ops: [], roof: {} }); }
      for (const o of bareStrips(app)) { const b = bbox(o), x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2; if (!mine(x, z)) out.push({ hand: true, key: 'o' + o.id, base: 'strip', cx: r2(x * S), cz: r2(z * S), a: r2((b.x1 - b.x0) * S), b: r2((b.z1 - b.z0) * S), ops: [], roof: {} }); } return out; }
    for (const q of l.st?.own?.items || []) {
      if (!q.floors?.length || mine(q.x, q.z)) continue; const B = buildingAt(app, new V(q.x, 0, q.z)); if (!B || B.length < 8 || !B.some((b) => Math.abs(b.x - q.x) * S < q.size[0] / 2 + 0.3 && Math.abs(b.z - q.z) * S < q.size[1] / 2 + 0.3)) continue;
      const p = { hand: true, key: 'h' + q.id, cx: r2(q.x * S), cz: r2(q.z * S), a: q.size[0], b: q.size[1], storeys: q.storeys, ops: [], roof: { style: 'gable' } };
      if (kind === 'window') { p.wins = (q.gaps || []).map((o) => winFor(o, q, B)).filter(Boolean); const door = p.wins.some((w) => /^(door|gar)/.test(w.key)); if (!q.door && !door) { const w = p.wins.filter((e) => e.floor && e.w <= 1500 && !doorFits('door1', e.w, e.h)).sort((e, f) => e.w - f.w)[0]; if (w) w.key = 'door1'; } for (const w of p.wins) delete w.floor; p.ops = p.wins; if (p.wins.length) out.push(p); else if (q.gaps?.length) out.push({ ...p, why: 'lintel' }); continue; }
      // (the walls' top: level all round — the ring beam and the roof stand on it; or the slab over them)
      const slab = O.all('belt').filter((b) => isSlab(b) && b.fill >= 0.95 && (([x, z]) => Math.abs(x - q.x) * S < q.size[0] / 2 && Math.abs(z - q.z) * S < q.size[1] / 2)(toWorld(b, b.ni * b.c / 2, b.nj * b.c / 2))).sort((a, b) => b.top - a.top)[0], T = Math.max(...B.map((b) => b.top)), len = (f) => B.filter(f).reduce((v, b) => v + b.hl * 2, 0);
      if (slab && slab.top + slab.H > T - 700 * MM) { p.slab = slab.id; p.belt = false; p.roof = { style: 'flat' }; } else { const y0 = Math.min(...B.map((b) => b.bot)); p.wt = T; const t = B.filter((b) => b.top > T - 20 * MM).sort((a, b) => a.z - b.z)[0]; p.at = [t.x, t.z]; if (len((b) => b.top > T - 20 * MM) < 0.75 * len((b) => b.bot < y0 + 60 * MM)) p.why = 'top'; if (this.roofRec(p)) p.why = null; }
      if (kind === 'mason' && (p.belt === false || this.roofRec(p))) continue; out.push(p);
    }
    return out;
  }
  // (a pit; or the trench of a strip foundation, closed round, its sides square: crewStrip.js)
  outline(p) { const x = p.cx * M, z = p.cz * M, all = this.app.objects.all('outline'), O = all.filter((o) => o.kind === 'rect'); return (p.base === 'strip' ? all.find((o) => squareStrip(o) && ((b) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1)(bbox(o))) : null) || O.find((o) => p.cx * M > o.x0 && p.cx * M < o.x1 && p.cz * M > o.z0 && p.cz * M < o.z1) || null; }

  // (on a client's job the pay to come is counted in: the crew and the materials may go on it)
  get credit() { return this.app.levels?.def?.job ? this.app.levels.def.pay : 0; }

  // ---- what there is to do: { left (0…1), size (m², m³, …), unit, usd: [cheap, good], why (it can not begin) } ----
  quote(kind, opt) {
    const C = CREWS[kind], w = this.work(kind, opt); if (!w) return null;
    // (the plot's: a good crew's price is the work the buyer pays for — yardValue.js)
    if (w.wage != null) return { ...w, usd: C.rate.map((r) => Math.max(60, Math.round(w.wage * r / C.rate[1] * w.left / 10) * 10)) };
    const usd = C.rate.map((r) => Math.max(r ? 60 : 0, Math.round(r * w.size * w.left / 10) * 10)); return { ...w, usd };
  }
  work(kind, opt) {
    const app = this.app, d = app.levels?.def, p = this.spec(kind);
    if (d && !d.job && ['fence', 'pool', 'garden'].includes(kind)) return yardWork(app, kind, opt);
    if (kind === 'fence') { if (d?.job !== 'fence') return null; const st = app.levels.st, k = st ? ['posts', 'conc', 'fill', 'wicket'].reduce((s, q) => s + (st[q]?.k || 0), 0) / 4 : 0; return { left: k > 0.99 ? 0 : 1 - k, size: d.q.len, unit: ['м', 'm'] }; }
    if (kind === 'concrete' && d?.job === 'blind') { const st = app.levels.st, k = st ? ['form', 'bed', 'top', 'strip'].reduce((s, q) => s + (st[q]?.k || 0), 0) / 4 : 0; return { left: 1 - k, size: (d.q.size[0] + d.q.size[1]) * 2 * 0.62, unit: ['м²', 'm²'] }; }
    // (the facade is measured off the walls themselves: a house built by hand with no project has one too)
    if (kind === 'facade') { const st = app.levels.st, f = st?.facade; return !d || d.job || !st ? null : { left: f?.ok ? 0 : 1 - (f?.k || 0), size: f?.area || (p ? facadeOf(p).area : 0), unit: ['м²', 'm²'], ...(['walls', 'roof', 'open'].every((k) => st[k]?.ok) && f?.area ? {} : { why: 'open' }) }; }
    if (!p) return d && !d.job && kind !== 'fence' ? { left: 1, size: d.size[0] * d.size[1], unit: ['м²', 'm²'], why: this.lacks(kind) } : null;
    return this._work(kind, p);
  }
  // (nothing to work by: what the player is told — a crew digs a rectangle; walls only by a project)
  lacks(kind) { return kind === 'concrete' && this.app.objects.all('outline').some((o) => !o.pool && o.kind !== 'rect' && !squareStrip(o)) ? 'rect' : (kind === 'roof' || kind === 'window') && this.app.objects.all('unit').length > 10 ? 'walls' : 'project'; }
  // the walls of a building of its own up to the last block, its slabs and its ring beam
  up(p) { if (p.hand) return !p.why && (p.belt === false || !!this.roofRec(p) || !!this.belt(p, p)?.stripped); if (!p.own) return !!this.app.levels.st?.walls?.ok; const w = this._work('mason', p); return !w.why && w.left < 0.001; }
  _work(kind, p) {
    const app = this.app, d = app.levels.def;
    if (p.hand && p.why) return { left: 1, size: 1, unit: ['м²', 'm²'], why: p.why };
    if (kind === 'concrete') { if (d.job) return null; const so = this.outline(p), ramp = () => p.gate && p.ops.some((g) => /^gar/.test(g.key || '') && !this.rampAt(p, bbox(so), g).done); if (so?.kind === 'trench') { const k = stripLeft(app, so, this.forms(p)); return { left: k > 0.001 ? k : ramp() ? 0.03 : 0, size: sizeOf('concrete', p), unit: ['м²', 'm²'] }; } const G = this.soil(p); return { left: G.conc > 0.93 && !this.forms(p).length ? (ramp() ? 0.03 : 0) : 1 - 0.35 * G.dug - 0.25 * G.bed - 0.35 * G.conc, size: p.a * p.b, unit: ['м²', 'm²'] }; }
    if (kind === 'mason') {
      if (d.job) return { left: this.belt(p)?.stripped ? 0 : 1, size: 2 * (p.a + p.b) * 0.16, unit: ['м³', 'm³'] };
      if (p.hand) { const b = this.belt(p, p); return { left: b?.stripped ? 0 : b?.fill >= 0.95 ? 0.2 : 1, size: 2 * (p.a + p.b) * 0.16, unit: ['м³', 'm³'], hand: true }; }
      const P = this.pieces(p), miss = P ? this.missing(P.units).length / P.units.length : 1, F = floorsOf(p), n = F.length - 1, over = P ? F.slice(0, n).filter((_, k) => { const Q = this.slabsAt(P.floors[k].wt, p); return Q.length && Q.every((b) => b.stripped) && !this.bare(P.floors[k].wt, p).length; }).length : 0, b = p.belt === false ? { stripped: true } : this.belt(p, P); return { left: miss * (n ? 0.7 : 0.85) + (n ? 0.25 * (1 - over / n) : 0) + (b?.stripped ? 0 : n ? 0.05 : 0.15), size: sizeOf('mason', p), unit: ['м³', 'm³'], ...(P ? {} : { why: 'slab' }) };
    }
    if (kind === 'roof' && p.roof.style === 'flat') { const R = this.flatRec(p), n = R ? FLAT.filter(([k]) => R.rec?.[k]?.length).length : 0; return { left: 1 - n / FLAT.length, size: sizeOf('roof', p.hand ? { ...p, ops: [], courses: 0, floors: [] } : p), unit: ['м²', 'm²'], ...(p.hand ? { hand: true, flat: true } : {}), ...(R && this.up(p) ? {} : { why: 'walls' }) }; }
    if (kind === 'roof') { const r = this.roofRec(p), sq = r ? stepsOf(r) : STEPS, n = r ? sq.filter((k) => r.done?.[k] === true).length : 0, up = app.objects.all('unit').length > 40 && !!findHouse(app, new V(p.cx * M, 0, p.cz * M), true); return { left: 1 - n / sq.length, size: d.job || p.hand ? (p.a + 1) * (p.b + 1) : sizeOf('roof', p), unit: ['м²', 'm²'], ...(p.hand ? { hand: true, begun: !!r } : {}), ...(up && (d.job || this.up(p)) ? {} : { why: 'walls' }) }; }
    if (kind === 'window') { const w = p.ops.filter((o) => o.key), have = this.missingWins(p); return { left: have.length / Math.max(1, w.length), size: w.length, unit: ['шт', 'pcs'], ...(p.hand || (this.pieces(p) && app.levels.st?.[d.job ? 'gate' : 'walls'] && (d.job || this.up(p))) ? {} : { why: 'walls' }) }; }
    return null;
  }
  hire(kind, tier, opt) {
    const app = this.app, q = this.quote(kind, opt); if (!q || q.why || !(q.left > 0.001) || this.rec) return false;
    const usd = q.usd[tier]; if (app.budget.money + this.credit < usd) { app.ui.toast(L('На бригаду не хватает денег', 'Not enough money for the crew')); return false; }
    if (app.journal.pending) app.journal.commit(app.clock);
    const p = BUILD.includes(kind) ? this.spec(kind) : null, job = !!app.levels.def.job, to = !p || job ? {} : p.hand ? { hand: { ...p, ...(kind === 'roof' && !p.slab ? { roof: { style: opt in STYLES ? opt : 'gable', pitch: STYLES[opt] || 30 } } : {}) } } : { plan: p.id };
    const C = CREWS[kind], rules = app.levels.def.rules, list = C.bad.filter((b) => !rules || !app.levels.def.job || rules.includes(b) || (b === 'compact' && 0)), bad = [];
    if (tier === 0 && list.length && Math.random() < RISK) bad.push(list[Math.floor(Math.random() * list.length)]);
    if (usd) app.objects.add({ type: 'wage', usd: -usd, crew: kind });
    app.objects.add({ type: 'crew', kind, tier, bad, usd, t: app.clock, ...(q.wage != null ? { opt: optOf(kind, opt) } : {}), ...to });
    app.sfx?.cash?.(); app.budget.refresh(); app.scheduleSave?.(); this.look(kind, opt); this.bar(); this.touchT = -1e9;
    return true;
  }
  // (the camera to where they work — once; the finger may turn it any way after)
  look(kind, opt) {
    const app = this.app, p = this.spec(), d = app.levels.def, g = app.rig.goal;
    if (!d.job && ['fence', 'pool', 'garden'].includes(kind)) { const [x, z, far] = yardLook(app, kind, opt); g.target.set(x * M, 0.08, z * M); g.dist = far * M; g.pitch = 0.62; g.yaw = kind === 'pool' && z > 0 ? 0.35 : Math.PI - 0.5; app.poke?.(); return; } if (!p) { if (d.job === 'fence') return; g.target.set(0, 0.1, 0); g.dist = 20 * M; g.pitch = 0.5; return; }
    const up = ((p.storeys || 1) - 1) * 3 * (kind === 'roof' ? 1 : kind === 'window' ? 0.5 : 0); g.target.set(p.cx * M, ((kind === 'concrete' ? 0 : kind === 'roof' ? 2.6 : 1.2) + up) * M + 0.02, p.cz * M); g.dist = (kind === 'concrete' ? 20 : 23) * M * Math.max(1, Math.min(1.6, p.a / 9), 0.85 + 0.17 * (p.storeys || 1)); g.pitch = kind === 'roof' ? 0.62 : 0.5; app.poke?.();
  }
  dismiss() { const r = this.rec; if (r) this.app.objects.remove(r.id); for (const t of this._tapes?.values() || []) this.app.scene.remove(t); this._tapes = null; if (r?.kind === 'facade') this.app.wallView.roofDirty = true; this.fast = false; this.bar(); this.app.scheduleSave?.(); this.app.levels.refresh(true); }

  // ---- every frame: the next piece of work when the last is done and the hand is free ----
  update(dt) {
    const app = this.app, r = this.rec; if (!r) { if (this.el && !this.el.hidden) this.bar(); return; }
    if (app.physJob) { const h = RAIN[this.wetK]?.fresh; if (h) this.freshUntil = Math.max(this.freshUntil, app.clock + h); if (app.physJob.crew) app.physJob.rate = (app.physJob.crew || 1) * (this.fast ? 3 : 1); return; }
    this.t += dt; if (this.t < 0.12 || app.journal.pending || app.physLoading || app.wallTool.dpc?.busy || app.wallTool.busy) return; this.t = 0;
    if (Object.values(app.concreteTools).some((t) => t.busy) || app.machineTool.busy() || app.shovelTool.busy) return;
    if (this.waits && this.fast) app.sky.weatherT -= 2; this.wetK = null; let f = null; try { f = this[`_${r.kind}`](r); } catch (e) { console.warn('crew', r.kind, e); f = null; this.err = String(e); }
    if (r.kind === 'mason' && ((A) => A.length >= (f ? 5 : 2) && (A.at(-1).e || 1) + (A.at(-2).e || 1) <= 10)(this.lone)) f = [L('Складывают пустые поддоны', 'Piling up the empty pallets'), () => this.tidy()];
    if (!f) { const C = CREWS[r.kind]; this.dismiss(); app.ui.toast(L(`${C.name[0]} закончили. Проверьте работу`, `${C.name[1]}: done. Look the work over`)); app.sfx?.play?.('till'); return; }
    if (app.budget.on && app.budget.money + this.credit < 0) { this.say(L('Стоят: нет денег на материалы', 'Standing idle: no money for materials')); this.t = -1; return; }
    this.waits = !!f.waits; this.say(f[0]); if (f.waits) { this.wetK = null; this.t = -1; return; } f[1](); if (app.physJob) app.physJob.crew = f[2] || 1;
    app.poke?.();
  }
  // ---- the weather (the owner, 2026-12-23: «Делай» — the realist's list 431) ----
  // k: a job the rain spoils (RAIN) → the step «they wait it out», or null: it may begin. go: it goes on with what is fresh (the mesh into the glue,
  // the plaster floated) — never broken off. With the forecast in hand nothing new is begun before a rain, and none comes on what is being
  // done or has not set (holdsRain, asked by the sky)
  rain(k, go = false) {
    const app = this.app, sky = app.sky, R = RAIN[k]; this.wetK = k; if (!sky?.on || (go && app.clock < this.freshUntil)) return null;
    const auto = (app.settings.weather || 'auto') === 'auto', now = sky.rain > 0.1, near = !now && sky.raining, due = auto && !now && !near && sky.weatherT <= 0 && app.clock < this.freshUntil;
    const say = now ? L(`Дождь: ${R.why[0]}`, `Rain: ${R.why[1]}`) : near ? L(`Скоро дождь: ${R.why[0]}`, `Rain is coming: ${R.why[1]}`) : due ? L('Обещают дождь: новое не начинают', 'Rain is forecast: nothing new is begun') : sky.wet > (R.dry ?? 9) ? L(...R.say) : null;
    if (!say) return null; const f = [say, () => {}]; f.waits = true; return f;
  }
  get holdsRain() { return !!(this.rec && this.wetK && (this.app.physJob || this.app.physLoading)) || this.app.clock < this.freshUntil; }
  // (the player will not sit through it: a day gone by, the sky clear, the ground dry enough)
  sitOut() {
    const app = this.app; if (!this.waits || app.disasterTool.running) return; app.sky.clearUp(); this.waits = false; this.t = 0; this.wait(1, L('Прошли сутки: дождь кончился, основание подсохло', 'A day later: the rain is over, the base has dried'));
    app.scheduleSave?.(); app.poke?.();
  }
  say(s) { if (this.now === s && this.el && !this.el.hidden) return; this.now = s; this.bar(); }
  bar() {
    const r = this.rec; if (!this.el) { this.el = document.createElement('div'); this.el.id = 'crew-bar'; this.el.className = 'crew-bar'; this.el.dataset.notr = ''; document.getElementById('ui')?.append(this.el); }
    this.el.hidden = !r; document.getElementById('ui')?.classList.toggle('crewed', !!r); if (!r) return; if (this.app.shovel) this.app.shovel.root.visible = false; const C = CREWS[r.kind];
    this.el.innerHTML = `<img src="${pic(r.kind, r.tier)}" alt=""><span><b>${L(...C.name)}</b><small>${this.now || ''}</small></span>${this.waits ? `<button data-c="sit">${L('Переждать', 'Skip a day')}</button>` : `<button data-c="fast" class="${this.fast ? 'on' : ''}" aria-label="${L('Быстрее', 'Faster')}">×3</button>`}`;
    const fast = this.el.querySelector('[data-c=fast]'), sit = this.el.querySelector('[data-c=sit]'); if (fast) fast.onclick = () => { this.fast = !this.fast; this.bar(); }; if (sit) sit.onclick = () => this.sitOut();
  }

  // ---- the foundation -----------------------------------------------------------------------------------------
  soil(p) {
    const t = this.app.terrain, o = this.outline(p), out = { n: 0, dug: 0, bed: 0, sand: 0, comp: 0, conc: 0 }; if (!o) return out; if (o.kind === 'trench') return stripSoil(this.app, o); const K = t.lH.length / t.nat.length;
    for (let z = o.z0 + 0.15 * M; z < o.z1 - 0.1 * M; z += 0.2 * M) for (let x = o.x0 + 0.15 * M; x < o.x1 - 0.1 * M; x += 0.2 * M) {
      const i = t.index(x, z); out.n++; if (t.orig[i] - t.nat[i] > 300 * MM) out.dug++; let s = 0, g = 0; for (let k = 0; k < t.lN[i]; k++) { const m = t.lM[i * K + k], h = t.lH[i * K + k]; if (m === M_SAND) s += h; if (m === M_G5 || m === M_G20) g += h; }
      if (s > 110 * MM) out.sand++; if (s + g > 210 * MM) out.bed++; if (t.comp[i] > 0.8) out.comp++; if (t.conc[i] > 180 * MM) out.conc++;
    }
    for (const k of ['dug', 'sand', 'bed', 'comp', 'conc']) out[k] /= Math.max(1, out.n); return out;
  }
  forms(p) { const o = this.outline(p); return o ? this.app.objects.all('form').filter((f) => f.outlineId === o.id) : []; }
  _concrete(r) {
    const app = this.app, d = app.levels.def; if (d.job === 'blind') return this._blindArea(r, d);
    const p = this.spec(), o = p && this.outline(p); if (!o) return null; const way = () => { if (p.gate) for (const g of p.ops) if (/^gar/.test(g.key || '') && !this.rampAt(p, bbox(o), g).done) return [L('Пандус из щебня к воротам', 'A gravel ramp up to the gate'), () => this.ramp(p, { ...bbox(o), id: o.id }, g)]; return null; };
    if (o.kind === 'trench') return stripStep(this, r, o) || way(); const G = this.soil(p), F = this.forms(p), cage = app.objects.all('cage').some((c) => c.outlineId === o.id);
    if (G.conc < 0.93) {
      if (G.dug < 0.97 && G.bed < 0.5) {
        // (the excavator and the truck come first; no machine could be read — by hand)
        const mt = app.machineTool; if (!(mt.exc?.loaded && mt.truck?.loaded) && !this.noMachines) { if (!this._come) { this._come = 1; Promise.all([mt.ensureExc(), mt.ensureTruck()]).catch(() => { this.noMachines = true; }); this._comeT = performance.now(); } if (performance.now() - this._comeT > 25000) this.noMachines = true; return [L('Едет экскаватор', 'The excavator is on its way'), () => {}]; }
        return [L('Копают котлован', 'Digging the pit'), () => { if (this.noMachines || G.dug > 0.4 || !digRoom(app, o) || !crewDig(app, o)) digPit(app, o); }];
      }
      if (G.sand < 0.95 && G.bed < 0.95) return [L('Песчаная подушка 15 см', 'A sand bed, 15 cm'), () => bedPit(app, o, 150, 'sand', null, { ram: !r.bad.includes('compact') })];
      if (G.bed < 0.95) return [L('Щебень 10 см', 'Gravel, 10 cm'), () => bedPit(app, o, 250, 'g20', null, { from: 150, ram: !r.bad.includes('compact') })];
      if (!F.length) return [L('Ставят опалубку', 'Setting the boards'), () => { const k = app.settings.slab; app.settings.slab = 250; app.formTool.formAround(o); app.settings.slab = k; }];
      if (!cage && !r.bad.includes('rebar')) return [L('Вяжут каркас', 'Tying the rebar'), () => { const k = app.settings.slab; app.settings.slab = 250; try { app.rebarTool.cageIn(o); } finally { app.settings.slab = k; } }, 0.6];
      return this.rain('pour') || [L('Льют бетон', 'Pouring the concrete'), () => this.pour(o)];
    }
    if (F.length) return [L('Снимают опалубку', 'Taking the boards off'), () => { if (app.formTool.softFor(F) > 0) this.days(); app.formTool.strip(new V((o.x0 + o.x1) / 2, 0, (o.z0 + o.z1) / 2), {}); }];
    return way();
  }
  // a garage's way in: gravel from the ground up to the slab before its gate, 9 %, rammed (a car takes no step of 15 cm); laid to the concrete itself — the
  // cell by it left empty was a groove 100 mm wide; its foot let into the ground, for gravel is nowhere thinner than 40 mm (the realist, 437)
  rampAt(p, o, g) {
    const t = this.app.terrain, X = (p.cx + g.at) * M, half = (g.w / 2 + 200) * MM, z1 = o.z0, top = t.heightAt(X, o.z0 + 0.3 * M) - 8 * MM, g0 = t.nat[t.index(X, z1 - 2.6 * M)], h = Math.max(0, top - g0), run = h / 0.09, i = t.index(X, z1 - 0.23 * M);
    return { X, half, z1, top, g0, run, done: h < 30 * MM || top - t.nat[i] - t.loose[i] < 60 * MM || !t.inside(X, z1 - run) };
  }
  ramp(p, o, g) {
    const app = this.app, t = app.terrain, G = app.concreteGear, { X, half, z1, top, run } = this.rampAt(p, o, g), cells = [], stones = [], THIN = 50 * MM; let a0 = 1e9, a1 = -1, b0 = 1e9, b1 = -1;
    const wob = (x) => (Math.sin(x / M * 9.1) + Math.sin(x / M * 21.7 + 1)) * 20 * MM, face = (d, e) => top - d * 0.09 - e * 0.7;
    for (let iz = 0; iz <= t.rz; iz++) for (let ix = 0; ix <= t.rx; ix++) {
      const x = t.toWorldX(ix), z = t.toWorldZ(iz), i = iz * t.nx + ix, d = z1 - z; if (d < -0.1 * M || d > run + 0.4 * M || t.conc[i] > 0) continue; const e = Math.max(0, Math.abs(x - X) - half); if (e > 0.5 * M) continue;
      const y = t.nat[i] + t.loose[i], want = face(Math.max(0, d), e), h = want - y, foot = d > run + wob(x) || h < 0;
      if (foot) { if (e < 0.05 * M && d > run - 0.1 * M && h < 0 && Math.random() < 0.014 * (1 - (d - run) / (0.4 * M))) stones.push([i, (8 + Math.random() * 9) * MM]); if (!(d <= run + wob(x) && e < 0.05 * M)) continue; }
      cells.push([i, Math.max(0, d), Math.max(h, 0), Math.max(0, THIN - Math.max(h, 0)), x, z]); a0 = Math.min(a0, ix); a1 = Math.max(a1, ix); b0 = Math.min(b0, iz); b1 = Math.max(b1, iz);
    }
    if (!cells.length) return; app.journal.begin('crew-ramp', { id: o.id }, app.clock); const off = () => { G.plateOn = false; G.set(null); app.sfx?.engine?.('compactor', 0); };
    // (each cell: cut so deep, filled 12 % over, sunk to its height under the plate)
    const C = cells.map(([i, d, h, cut, x, z]) => ({ i, d, x, z, cut, T: h + cut, y1: 0, in: 0, dug: 0, sat: 0 })), touch = () => t._touch(Math.max(0, a0 - 2), Math.max(0, b0 - 2), Math.min(t.rx, a1 + 2), Math.min(t.rz, b1 + 2));
    const sink = (c, k) => { if (k <= c.sat) return; const h0 = c.y1 + c.T * (1 + 0.12 * (1 - k)), y = t.nat[c.i] + t.loose[c.i]; if (y > h0) t._pop(c.i, Math.min(y - h0, t.loose[c.i])); else if (h0 - y > 1e-7) t._push(c.i, h0 - y, M_G5); c.sat = k; t.comp[c.i] = Math.max(t.comp[c.i], k); };
    // (the plate: three lanes along the gate, from the foot up, round at the ends of each)
    const n = 3, m = 0.3 * M, L0 = X - half + m, L1 = X + half - m, pts = [], zAt = (k) => z1 - 0.28 * M - (run - 0.5 * M) * (1 - (k + 0.5) / n) * 1.0; for (let k = 0; k < n; k++) pts.push(...(k % 2 ? [[L1, zAt(k)], [L0, zAt(k)]] : [[L0, zAt(k)], [L1, zAt(k)]]));
    const seg = []; let sum = 0; for (let k = 1; k < pts.length; k++) { const l = Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]); seg.push([sum, l]); sum += l; } const reach = Math.max(0.4 * M, run / n * 0.75); let yaw = null, pv = 0;
    new FitJob(app, { steps: [
      [1, (u) => { for (const c of C) if (c.cut > 0) { const w = c.cut * u, r = w - c.dug; if (r > 1e-7) { const l = Math.min(r, t.loose[c.i]); if (l > 0) t._pop(c.i, l); if (r - l > 0) t.nat[c.i] -= r - l; c.dug = w; } } touch(); if (Math.random() < 0.06) app.sfx?.play?.('shovel_dig', { vol: 0.4, gap: 0.3 }); if (u >= 1) for (const c of C) c.y1 = t.nat[c.i] + t.loose[c.i]; }],
      [2.6, (u) => { for (const c of C) { const k = u >= 1 ? 1 : Math.max(0, Math.min(1, (u * 1.35 * run - c.d) / (0.35 * run))), v = c.T * 1.12 * k; if (v > c.in + 1e-7) { t._push(c.i, v - c.in, M_G5); c.in = v; } } if (u >= 1) for (const [i, h] of stones) t._push(i, h, M_G5); touch(); if (u < 1 && Math.random() < 0.2) app.sfx?.pour?.(0.4, 'gravel_pour'); if (Math.random() < 0.05) app.sfx?.play?.('rake', { vol: 0.4 }); }],
      [sum / M / 0.9, (u) => {
        const s = u * sum; let k = seg.findIndex(([a, l]) => s <= a + l); if (k < 0) k = seg.length - 1; const [a, l] = seg[k], f = l ? Math.min(1, (s - a) / l) : 0, x = pts[k][0] + (pts[k + 1][0] - pts[k][0]) * f, z = pts[k][1] + (pts[k + 1][1] - pts[k][1]) * f, d = z1 - z;
        // (it turns as it goes, a lane's end to the next one's start; lying along the slope)
        const lane = k % 2 ? k + 1 : k, go = Math.floor(lane / 2) % 2 ? -Math.PI / 2 : Math.PI / 2, dt = Math.max(0, u - pv) * sum / M / 0.9; pv = u; if (yaw == null) yaw = go; const turn = go - yaw; yaw += Math.sign(turn) * Math.min(Math.abs(turn), dt * Math.PI / 0.9);
        for (const c of C) { const r = Math.hypot(c.x - x, c.z - z); if (r < reach) sink(c, Math.min(1, (reach - r) / (reach * 0.35))); }
        app.sfx?.engine?.('compactor', u < 1 ? 0.6 : 0); G.plateOn = true; G.plateSlope = [0, 0.09]; G.set('plate', new V(x, face(d, 0) + 4 * MM, z), yaw, u === 0);
        if (u >= 1) { for (const c of C) sink(c, 1); G.plateSlope = null; off(); } touch(); }]],
    onAbort: () => { G.plateSlope = null; off(); app.journal.cancel(); }, commit: () => { off(); app.journal.commit(app.clock); } });
  }
  days(say = null) { const app = this.app; app.clock += 220; app.terrain.clock = app.clock; app.sky?.pass(220); app.ui.toast(say || L('Прошло три дня: бетон окреп', 'Three days later: the concrete is strong')); }
  // (d days gone by between two jobs: a concrete, a coat, a glue left to set — the realist 431)
  wait(d, say) { const app = this.app; app.clock += 220 / 3 * d; app.terrain.clock = app.clock; app.sky?.pass(220 / 3 * d); app.ui.toast(say); }
  // the slab: the hose going to and fro ahead of a sloping front, the concrete level behind it (12 m³ in 14 s)
  // (T: how thick, mm; top: the level it is cast to — a floor between strips, to theirs; done: told of in the same entry)
  pour(o, { thick = 250, top: lvl = null, skin = false, done = null } = {}) {   // (skin: a thin slab on insulation — a vibrating rule there and back, no poker: its nose would be through the boards)
    const app = this.app, t = app.terrain, G = app.concreteGear, long = o.x1 - o.x0 >= o.z1 - o.z0, A0 = long ? o.x0 : o.z0, A1 = long ? o.x1 : o.z1, C0 = long ? o.z0 : o.x0, C1 = long ? o.z1 : o.x1, T = thick * MM, cells = [];
    const ix0 = Math.max(0, Math.floor(t.toCellX(o.x0))), ix1 = Math.min(t.rx, Math.ceil(t.toCellX(o.x1))), iz0 = Math.max(0, Math.floor(t.toCellZ(o.z0))), iz1 = Math.min(t.rz, Math.ceil(t.toCellZ(o.z1)));
    for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) { const x = t.toWorldX(ix), z = t.toWorldZ(iz); if (x >= o.x0 && x <= o.x1 && z >= o.z0 && z <= o.z1 && !(lvl != null && t.conc[iz * t.nx + ix] > 1e-6)) cells.push([iz * t.nx + ix, long ? x : z, long ? z : x]); }
    const base = cells.map(([i]) => t.nat[i] + t.loose[i]).sort((a, b) => a - b)[cells.length >> 1], top = lvl ?? base + T, off = () => { G.pump?.setStream(false); G.set(null); app.sfx?.engine?.('pump', 0); app.sfx?.engine?.('vibro', 0); };
    app.journal.begin('crew-pour', { id: o.id }, app.clock); const wide = C1 - C0, at = (a, b, y) => new V(long ? a : b, y, long ? b : a), way = bayWay(A0, A1, C0, C1),
      // (as the hose leaves it: waves of about a metre, a ridge along each of its bays, lumps — half of it gone under the poker, all under the rule; the realist, 452)
      HV = Math.min(1, thick / 200), bump = (a, b) => { const x = a / M, z = b / M; let r = 9; for (const l of way.lines) r = Math.min(r, Math.abs(a - l) / M); return ((Math.sin(a * 63 + b * 29) + Math.sin(b * 87 - a * 41)) * 4 + (Math.sin(5.9 * x + 1.7 * Math.sin(1.9 * z)) + Math.sin(6.7 * z + 1.9 * Math.sin(2.3 * x) + 1)) * 9 + 10 * Math.exp(-r * r / 0.08) - 4) * HV * MM; }, work = new Float32Array(cells.length);
    // (the ground told of the cells that changed alone: the front, the strip under the rule — not of the whole slab at every frame, 444)
    let bx = null; const mark = (i) => { const ix = i % t.nx, iz = (i / t.nx) | 0; if (!bx) bx = [ix, iz, ix, iz]; else { if (ix < bx[0]) bx[0] = ix; if (iz < bx[1]) bx[1] = iz; if (ix > bx[2]) bx[2] = ix; if (iz > bx[3]) bx[3] = iz; } }, tell = () => { if (bx) t._touch(...bx); bx = null; };
    const lay = (i, a, b, k, flat) => { const want = Math.max(0, (top - t.nat[i] - t.loose[i]) * (k >= 1 ? 1 : k * (2 - k)) + bump(a, b) * Math.max(0, Math.min(1, (k - 0.2) / 0.5)) * (1 - flat)); if (t.conc[i] <= 1e-6) { t.cBase[i] = 0; t.cY[i] = 0; t.cTime[i] = app.clock; } t.conc[i] = want; };
    // (452: bay after bay, the concrete where the stream falls — pourWay.js; the poker put in, held, taken out; its nose 50 mm off the bed)
    const rows = Math.max(2, Math.ceil(wide / (1.9 * M))), flatC = cells.map(([, a, b]) => [a, b]), lie = tongue(flatC), dip = pokes(A0, A1, C0, C1), touch = poked(dip), TAIL = 0.9, T1 = way.T + 0.5, NOSE = 240 * MM; let pu = 0;
    const grow = (list) => { for (const n of list) { const [i, a, b] = cells[n]; lay(i, a, b, lie.k[n], 0); t.cSm[i] = 0.3; t.cY[i] = 0.001; mark(i); } };
    new FitJob(app, {
      steps: [[0.1, () => { app.sfx?.engine?.('pump', 0.5); }], [T1, (u) => {
        const [a, c] = way.at(u * T1), q = at(a, c, 0); q.y = t.heightAt(q.x, q.z); const p = streamAt(app, q, (x, z) => (t.inside(x, z) ? t.heightAt(x, z) : q.y)); if (p) grow(lie.to(long ? p[0] : p[1], long ? p[1] : p[0], Math.max(0, u - pu) * T1)); else lie.stop(); pu = u; tell();
      }], [0, () => off()], [TAIL, (u) => { grow(lie.rest(u)); tell(); }],
      ...(skin ? [] : [[dip.T, (u) => { const p = dip.at(u * dip.T), low = top - T + 50 * MM; G.set('vibro', at(p.a, p.c, low + (top + 90 * MM - low) * p.out + NOSE), 0, true); app.sfx?.engine?.('vibro', u < 1 ? 0.35 : 0);
        touch(flatC, u * dip.T, (n, v) => { if (v <= work[n]) return; work[n] = v; const [i, a, b] = cells[n]; lay(i, a, b, 1, 0.5 * v); t.cSm[i] = 0.3 + 0.22 * v; mark(i); }); tell(); }]]),
      [skin ? rows * 2 * (A1 - A0) / M / 1.5 : Math.max(2.6, rows * (A1 - A0) / M / 3.4), (u) => { const f = u * rows * 0.9999, S = ruleAt(u, rows), w = S.w, g = skin ? 1 - Math.abs(1 - 2 * (f - w)) : S.g, back = skin && f - w > 0.5, a = A0 + (A1 - A0) * g; app.sfx?.engine?.('vibro', skin && u < 1 ? 0.4 : 0); G.set('screed', at(a, C0 + wide * ((skin ? w : S.b) + 0.5) / rows, top), long ? Math.PI / 2 : 0); for (const [i, p, b] of cells) { const l = Math.floor((b - C0) / wide * rows); if (skin ? l < w || (l === w && (back || p <= a)) || u >= 1 : S.has(l, (p - A0) / (A1 - A0))) { if (t.cSm[i] < 0.7) { lay(i, p, b, 1, 1); mark(i); t.cSm[i] = 0.75; } } } if (u >= 1) t._touch(ix0, iz0, ix1, iz1); else tell(); app.sfx?.play?.('rake', { vol: 0.25, gap: 0.5 }); }], [0.1, () => off()]],
      onAbort: () => { off(); app.journal.cancel(); }, commit: () => { off(); for (const [i, a, b] of cells) { lay(i, a, b, 1, 1); t.cSm[i] = 1; t.cY[i] = 0; } t.cActive = null; done?.(); app.journal.commit(app.clock); },
    });
  }

  // ---- the walls -----------------------------------------------------------------------------------------------
  pieces(p, bad = this.rec?.kind === 'mason' ? this.rec.bad : []) {
    if (p.hand) return null; const app = this.app, t = app.terrain, x = p.cx * M, z = p.cz * M; if (!t.inside(x, z) || !(t.conc[t.index(x, z)] > 100 * MM)) return null;
    const top = t.heightAt(x, z), key = [p.key || 'g', p.a, p.b, p.cx, p.cz, top.toFixed(5), bad.join()].join('|'); this._pm ||= new Map(); if (this._pm.has(key)) return this._pm.get(key); if (this._pm.size > 12) this._pm.clear();
    const fix = (ops) => { const first = ops.findIndex((o) => o.sill > 0); return ops.map((o, i) => (bad.includes('lintel') && i === first ? { ...o, noLintel: true } : o)); }; const out = housePieces({ ...p, stack: bad.includes('bond'), ops: fix(p.ops), floors: p.floors?.map((f, i) => (i ? f : { ...f, ops: fix(f.ops) })) }, top); this._pm.set(key, out); return out;
  }
  // (a place is taken where there is masonry already: the player's own blocks are built on, not through)
  missing(list) {
    const cell = 0.7 * M, map = new Map(), key = (x, y, z) => `${Math.floor(x / cell)},${Math.round(y / (253 * MM))},${Math.floor(z / cell)}`;
    for (const u of this.app.objects.all('unit')) if (u.p && u.s) { const k = key(...u.p); (map.get(k) || map.set(k, []).get(k)).push(u); }
    const over = (u) => { for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) for (const v of map.get(`${Math.floor(u.p[0] / cell) + i},${Math.round(u.p[1] / (253 * MM)) + j},${Math.floor(u.p[2] / cell) + k}`) || []) { const Xu = Math.abs(u.q[1]) < 0.1 || Math.abs(u.q[1]) > 0.99, Xv = Math.abs(v.q[1]) < 0.1 || Math.abs(v.q[1]) > 0.99, w = (o, X, i2) => (i2 ? (X ? o.s[2] : o.s[0]) : (X ? o.s[0] : o.s[2])) / 2; if (Math.abs(u.p[1] - v.p[1]) < 130 * MM && Math.abs(u.p[0] - v.p[0]) < w(u, Xu, 0) + w(v, Xv, 0) - 30 * MM && Math.abs(u.p[2] - v.p[2]) < w(u, Xu, 1) + w(v, Xv, 1) - 30 * MM) return true; } return false; };
    return list.filter((u) => !over(u));
  }
  // the ring beam on the top of its walls; a floor's slab on the walls that end at wt
  belt(p, P = null) { const wt = P ? P.wt : null; return this.app.objects.all('belt').find((b) => { if (b.kind || b.lform) return false; const [x, z] = toWorld(b, b.ni * b.c / 2, b.nj * b.c / 2); return Math.hypot(x - p.cx * M, z - p.cz * M) < 2.5 * M && (wt == null || Math.abs(b.top - wt) < 0.3 * M); }) || null; }
  slabAt(wt, p) { return this.slabsAt(wt, p)[0] || null; }
  // (a row of sections, 446: the player may have cast one section's floor by himself — several slabs at one level; bare: the sections with none)
  bare(wt, p) { const Q = this.slabsAt(wt, p); return (p.secs || []).map((_, i) => i).filter((i) => !Q.some((b) => beltContains(b, (p.cx + p.secs[i][0] + 1.2) * M, (p.cz - p.b / 2 + 1.2) * M))); }
  slabsAt(wt, p) { return this.app.objects.all('belt').filter((b) => { if (!isSlab(b) || !(Math.abs(b.top - wt) < 0.15 * M)) return false; const [x, z] = toWorld(b, b.ni * b.c / 2, b.nj * b.c / 2); return Math.abs(x * S - p.cx) < p.a / 2 && Math.abs(z * S - p.cz) < p.b / 2; }); }
  // (the runs of the damp course with no block standing on them yet: where the first course is still to be laid)
  dpcLeft(list, low) {
    const out = []; for (const d of list) { const dx = d.b[0] - d.a[0], dz = d.b[1] - d.a[1], l = Math.hypot(dx, dz) || 1, X = Math.abs(dx) > Math.abs(dz), I = low.filter((u) => (Math.abs(u.q[1]) < 0.3) === X && Math.abs((u.p[0] - d.a[0]) * dz - (u.p[2] - d.a[1]) * dx) / l < 0.1 * M).map((u) => { const s = ((u.p[0] - d.a[0]) * dx + (u.p[2] - d.a[1]) * dz) / l; return [s - u.s[0] / 2, s + u.s[0] / 2]; }).sort((a, b) => a[0] - b[0]), R = [];
      for (const [a, b] of I) { const e = R.at(-1); if (e && a < e[1] + 0.05 * M) e[1] = Math.max(e[1], b); else R.push([a, b]); }
      for (const [a, b] of R) { const s = Math.max(0, a), e = Math.min(l, b); if (e - s > 0.3 * M) out.push({ ...d, a: [d.a[0] + dx * s / l, d.a[1] + dz * s / l], b: [d.a[0] + dx * e / l, d.a[1] + dz * e / l] }); } }
    return out;
  }
  _mason(r) {
    const app = this.app, p = this.spec(), O = app.objects, job = !!app.levels.def.job; if (!p) return null;
    if (!job && !p.hand) {
      const P = this.pieces(p); if (!P) return null; const none = this.missing(P.units);
      // (446: a row's first section laid by the player — the damp course goes on under the rest of the walls, not under his)
      const low = p.secs && none.length < P.units.length ? none.filter((u) => u.row === 0) : null, bed = !low ? P.dpc : this.dpcLeft(P.dpc, low);
      if (!r.bad.includes('dpc') && (low ? bed.length : none.length === P.units.length)) { const q = bed.find((d) => !O.all('dpc').some((e) => {
        // (laid: a strip along it over its middle — a wall longer than a roll has two of them, the middle of neither at the wall's: looked for by that, they rolled it out for ever, 437)
        const dx = e.b[0] - e.a[0], dz = e.b[1] - e.a[1], n = Math.hypot(dx, dz) || 1, x = (d.a[0] + d.b[0]) / 2 - e.a[0], z = (d.a[1] + d.b[1]) / 2 - e.a[1], along = (x * dx + z * dz) / n; return Math.abs(x * dz - z * dx) / n < 0.3 * M && along > -0.3 * M && along < n + 0.3 * M && Math.abs((d.b[0] - d.a[0]) * dz - (d.b[1] - d.a[1]) * dx) < 0.1 * n * Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]); })); if (q) return this.rain('roll') || [L('Гидроизоляция под стены', 'The damp course'), () => { app.settings.dpcW = 400; const n = O.all('dpc').length; app.wallTool.dpc.line(new V(q.a[0], q.y, q.a[1]), new V(q.b[0], q.y, q.b[1])); if (O.all('dpc').length === n) O.add({ ...q }); }]; }
      if (none.length) {
        const row = Math.min(...none.map((u) => u.row)), k = Math.floor(row / 100), F = floorsOf(p); for (let i = 0; i < k; i++) { const w = this.over(p, P, i, r); if (w) return w; }
        if (this._storey !== k) { this._storey = k; if (k && performance.now() - this.touchT > 4000) { app.rig.goal.target.y = (1.2 + 3 * k) * M; app.poke?.(); } }
        const us = none.filter((u) => u.row === row), ls = this.missing(P.lintels.filter((u) => u.row === row)); if (!this.stock(us.length)) return [L('Ждут блоки: нет денег', 'Waiting for blocks: no money'), () => {}];
        return this.rain('mason') || [F[k].parapet ? L('Кладут парапет', 'Laying the parapet') : (p.storeys > 1 ? L(`${k + 1} этаж: `, `Floor ${k + 1}: `) : '') + L(`${p.storeys > 1 ? 'ряд' : 'Кладут ряд'} ${row % 100 + 1} из ${F[k].courses}`, `${p.storeys > 1 ? 'course' : 'Laying course'} ${row % 100 + 1} of ${F[k].courses}`), () => this.course(us, ls)];
      }
    }
    const PP = job ? null : this.pieces(p); if (PP) for (let i = 0; i < PP.floors.length - 1; i++) { const w = this.over(p, PP, i, r); if (w) return w; }
    if (p.belt === false) return null;
    const wt = PP ? PP.wt : p.wt ?? Math.max(...O.all('unit').map((u) => (u.p ? u.p[1] + u.s[1] / 2 : 0))), b = this.belt(p, PP || (p.hand ? p : null)), cz = p.cz * M + (p.b / 2 - 0.15) * M;
    if (!b) { const f = findBelt(app, p.at ? new V(p.at[0], wt, p.at[1]) : new V((p.cx + (p.notch?.sz > 0 ? -p.notch.sx : -1) * p.a / 4) * M, wt, cz), null, null), rec = f?.rec || f?.belt || f; if (!rec?.mask) return null; return [L('Опалубка армопояса', 'Boards for the ring beam'), () => this.beltForm(rec)]; }
    if (b.stripped) return null; const caged = O.all('cage').some((c) => c.beltId === b.id);
    if (!(b.fill >= 0.95)) { if (!caged && !r.bad.includes('belt')) return [L('Каркас армопояса', 'The ring beam\'s cage'), () => this.cageIn(b, beltCage(b), 3)]; if (!b.studs?.length && p.roof?.style !== 'flat') return [L('Шпильки под мауэрлат', 'Studs for the wall plate'), () => this.studsIn(b)]; return this.rain('pour') || [L('Льют армопояс', 'Casting the ring beam'), () => this.beltPour(b)]; }
    return [L('Снимают доски пояса', 'Taking the ring beam\'s boards off'), () => { this.days(); this.taps(b, 'hammer', 1.2, () => app.journal.act('belt-strip', {}, app.clock, () => O.update(b.id, { stripped: true, set: true })), 'plank'); }];
  }
  // a floor over the storey k: the deck on its props, the stair's well boxed, two mats of bars, the concrete, a week, the props out, the
  // stair in — the next thing to do there, or null when all is done
  over(p, P, k, r) {
    const app = this.app, O = app.objects, wt = P.floors[k].wt, Q0 = this.slabsAt(wt, p), b = Q0.find((q) => !q.stripped) || (this.bare(wt, p).length ? null : Q0[0]), name = p.storeys > 1 && k + 1 < p.storeys ? L(`Перекрытие ${k + 1} этажа`, `Slab over floor ${k + 1}`) : L('Плита крыши', 'The roof slab'), sx = p.notch?.sz > 0 ? -p.notch.sx : -1, q0 = p.secs?.[this.bare(wt, p)[0]], at = new V((p.cx + (q0 ? (q0[0] + q0[1]) / 2 : sx * p.a / 4)) * M, wt, (p.cz + p.b / 2 - 0.15) * M);
    if (!b) {
      const F = findSlab(app, at, null, null, 0, Q0.length ? { follow: true, shape: 'walls', H: Math.round(Q0[0].H / MM) } : {});   // (by his: the same cells, the same thickness)
      if (!F?.rec) { this.err = 'no slab ' + k + ' ' + (F?.why || ''); return null; } let rec = F.rec; if (p.well && k + 1 < p.storeys) { const [x0, z0, x1, z1] = p.well, H = slabHole(rec, (p.cx + x0) * M, (p.cz + z0) * M, (p.cx + x1) * M, (p.cz + z1) * M); if (H.patch) rec = { ...rec, ...H.patch }; else this.err = H.why; }
      if (Q0.length) rec = slabMinus(rec, Q0);   // (up to the floor cast there before, not over it)
      if (p.wells && k + 1 < p.storeys) for (const [x0, z0, x1, z1] of p.wells) { const H = slabHole(rec, (p.cx + x0) * M, (p.cz + z0) * M, (p.cx + x1) * M, (p.cz + z1) * M); if (H.patch) rec = { ...rec, ...H.patch }; }
      // (an L-shaped house: the slab's step on the walls' faces too, not on its 100 mm cells — it stood 50 out of the walls there, a ledge with a flashing across the facade — 426)
      if (p.notch && !rec.lines) { const q = p.notch, [s1, t1] = toFrame(rec, (p.cx + q.sx * (p.a / 2 - q.w)) * M, (p.cz + q.sz * (p.b / 2 - q.d)) * M); rec = { ...rec, lines: [[+s1.toFixed(6)], [+t1.toFixed(6)]] }; }
      return [`${name}: ${L('стойки и палуба', 'props and deck')}`, () => this.slabForm(rec)];
    }
    if (!(b.fill >= 0.95)) {
      if (!O.all('cage').some((c) => c.beltId === b.id) && !r.bad.includes('belt')) return [`${name}: ${L('две сетки арматуры', 'two mats of rebar')}`, () => this.cageIn(b, slabCage(b, O), 8)];
      return this.rain('pour') || [`${name}: ${L('льют бетон', 'pouring')}`, () => this.slabPour(b)];
    }
    if (!b.stripped) { if (b.stripAt != null) return [`${name}: ${L('снимают стойки', 'the props come out')}`, () => { this.t = -0.4; if (app.clock - b.stripAt > 12) app.journal.act('belt-strip', {}, app.clock, () => O.update(b.id, { stripped: true, set: true })); }]; return [`${name}: ${L('снимают стойки', 'the props come out')}`, () => { if (uStrength(b, app.clock) < 1) this.days(L('Прошла неделя: плита держит себя сама', 'A week later: the slab carries itself')); app.sfx?.seq?.(['crowbar', 'plank', 'plank']); app.journal.act('belt-strip', {}, app.clock, () => O.update(b.id, { stripAt: +app.clock.toFixed(3) })); }]; }
    const up1 = O.all('stair').filter((q) => q.slab === b.id || Math.abs(q.y1 - b.top - b.H) < 0.2 * M), wi = p.wells ? p.wells.findIndex((_, i) => !up1.some((q) => secOf(p, q.x) === i)) : -1; let well = p.wells ? p.wells[wi] : !up1.length && p.well, his = false;
    // (446: the floor the player cast over his section — the stair in the opening he left, wherever it is; none left: it is cut out, with a diamond disc, the bars with it)
    if (p.wells && well && k + 1 < p.storeys) {
      const H = Q0.flatMap((q) => (q.holes || []).filter((h) => !h[4]).map((h) => [toWorld(q, h[0] * q.c, h[1] * q.c), toWorld(q, h[2] * q.c, h[3] * q.c)])).map(([a, c]) => [Math.min(a[0], c[0]) * S - p.cx, Math.min(a[1], c[1]) * S - p.cz, Math.max(a[0], c[0]) * S - p.cx, Math.max(a[1], c[1]) * S - p.cz]).filter((h) => secOf(p, (p.cx + (h[0] + h[2]) / 2) * M) === wi), mid = (h) => [(h[0] + h[2]) / 2, (h[1] + h[3]) / 2], near = H.find((h) => Math.abs(mid(h)[0] - mid(well)[0]) < 0.3 && Math.abs(mid(h)[1] - mid(well)[1]) < 0.5);
      if (!near && H.length) { well = H[0]; his = true; }
      if (!H.length) { const [x0, z0, x1, z1] = well, sl = Q0.find((q) => beltContains(q, (p.cx + mid(well)[0]) * M, (p.cz + mid(well)[1]) * M)), C = sl && slabHole(sl, (p.cx + x0) * M, (p.cz + z0) * M, (p.cx + x1) * M, (p.cz + z1) * M); if (C?.patch) return [L('Вырезают проём под лестницу', 'Cutting the stair opening'), () => this.cutHole(sl, C.patch, [x0, z0, x1, z1].map((v, i) => (v + (i % 2 ? p.cz : p.cx)) * M))]; }
    }
    if (well && k + 1 < p.storeys) {
      const S1 = app.wallTool.stair, s0 = app.settings, [x0, z0, x1, z1] = well, model = p.stair || 'wood', V1 = S1.V?.models; if (V1 && !V1.got?.has(model) && !this._st?.[model]) { (this._st ||= {})[model] = 1; V1.load(model).then(() => { this._st[model] = 2; }, () => { this._st[model] = 2; }); }
      if (this._st?.[model] === 1) return [L('Везут лестницу', 'The stair is on its way'), () => {}];
      const keep = [s0.stairKind, s0.stairModel, s0.stairFlip]; s0.stairKind = 'ready'; s0.stairModel = model; let Q = null; for (const flip of [false, true]) { s0.stairFlip = flip; const q0 = S1.plan(new V((p.cx + (x0 + x1) / 2) * M, P.floors[k].y0, (p.cz + (z0 + z1) / 2) * M)); const q = !his && q0?.rec && q0.rec.dir[0] + q0.rec.dir[1] < 0 ? { why: 'the other way' } : q0; if (q?.rec && !q.why) { Q = q; break; } if (!Q || q?.rec) Q = q; }   // (it comes up at the well's far edge, x+ / z+: the landing is there by the project)
      const put = Q?.rec && !Q.why; [s0.stairKind, s0.stairModel, s0.stairFlip] = keep; if (!put) { this.err = 'stair ' + k + ': ' + (Q?.why || 'none'); return null; }
      return [L('Ставят лестницу', 'Fitting the stair'), () => { const m0 = s0.stairModel; s0.stairModel = model; S1._ready(Q); s0.stairModel = m0; }];
    }
    return null;
  }
  // the deck of a slab put up: the props and the beams over the floor in rows, then the sheets — the record's own formwork shown when they are up
  slabForm(rec) {
    const app = this.app, W = app.wallView; app.journal.begin('slab-form', {}, app.clock); const id = app.objects.add({ ...rec, id: undefined }).id; let n = -1, ub = 0; W.reveal = { id, slab: true, u: 0, ub: 0 };
    new FitJob(app, { steps: [[11, (u) => {
      const q = Math.min(1, u / 0.8), e = u < 0.8 ? 0 : Math.ceil((u - 0.8) / 0.05 - 1e-9) / 4; W.reveal = { id, slab: true, u: q, ub: Math.min(1, e) }; if (e !== ub) { ub = e; W.dirty = true; app.sfx?.play?.('hammer_nail', { vol: 0.6 }); }
      const T = W.slabForm.revealTip; if (T && T.n !== n && q < 1) { n = T.n; app.sfx?.play?.(T.k === 'prop' ? 'pipe' : 'plank', { vol: 0.45, gap: 0.12, at: { x: T.at[0], y: T.at[1], z: T.at[2] } }); }
    }]], cleanup: () => { W.reveal = null; W.dirty = true; }, onAbort: () => app.journal.cancel(), commit: () => app.journal.commit(app.clock) });
  }
  // an opening sawn in a floor that is there: the disc round it, its dust, then the piece out; the bars cut with the concrete
  cutHole(b, patch, [x0, z0, x1, z1]) {
    const app = this.app, O = app.objects, y = b.top + b.H, C = [[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]], len = [x1 - x0, z1 - z0, x1 - x0, z1 - z0], all = 2 * (x1 - x0 + z1 - z0); app.journal.begin('slab-cut', {}, app.clock);
    new FitJob(app, { steps: [[3.2, (u) => {
      let d = u * all, i = 0; while (i < 3 && d > len[i]) d -= len[i++]; const f = Math.min(1, d / len[i]), at = new V(C[i][0] + (C[i + 1][0] - C[i][0]) * f, y + 0.01 * M, C[i][1] + (C[i + 1][1] - C[i][1]) * f);
      app.sfx?.play?.('grinder', { vol: 0.5, gap: 0.5, at }); app.particles?.emit?.(at, new V((Math.random() - 0.5) * 0.3, 0.2 + Math.random() * 0.2, (Math.random() - 0.5) * 0.3), 0, 0.0012 + Math.random() * 0.0012, 0, 0, 9);
    }]], onAbort: () => app.journal.cancel(), commit: () => { O.update(b.id, patch); const q = O.get(b.id), c = O.all('cage').find((r) => r.beltId === b.id); if (c) O.update(c.id, slabCage(q, O)); app.wallView.dirty = true; app.rebarView.dirty = true; app.journal.commit(app.clock); } });
  }
  // a cage put in: its chairs, bar after bar, then the ties with the hook (rebar.js: reveal)
  cageIn(b, c, dur) {
    const app = this.app, R = app.rebarView; app.journal.begin('slab-cage', {}, app.clock); const id = app.objects.add({ type: 'cage', beltId: b.id, ...c }).id, tie = c.ties?.length ? c.ties : null; let at = -1; R.reveal = { id, u: 0 };
    new FitJob(app, { steps: [[dur, (u) => {
      const q = Math.floor(u * dur * 12); if (q !== at || u >= 1) { at = q; R.reveal = { id, u }; R.dirty = true; if (u < 0.72) app.sfx?.play?.('rebar', { gap: 0.28, vol: 0.5 }); }
      if (tie && u > 0.72 && u < 1) { const f = (u - 0.72) / 0.28 * Math.min(tie.length, dur * 1.1), t = tie[Math.min(tie.length - 1, Math.floor(f / Math.min(tie.length, dur * 1.1) * tie.length))]; app.handTools.set('hook', new V(t[0], t[1], t[2]), UP, null, Math.abs(Math.sin(f * Math.PI)) * 0.6); app.sfx?.play?.('wire', { gap: 0.2, vol: 0.6 }); }
    }]], cleanup: () => { R.reveal = null; R.dirty = true; }, onAbort: () => app.journal.cancel(), commit: () => app.journal.commit(app.clock) });
  }
  // the concrete of a floor: the hose to and fro ahead of its sloping front, then the rule
  slabPour(b) {
    const app = this.app, ch = new BeltChannel(app, b), G = app.concreteGear, n = ch.h.length, cap = b.H / MM, C = ch.P.cells, long = b.ni >= b.nj, A = long ? b.ni : b.nj, B = long ? b.nj : b.ni, rows = Math.max(2, Math.ceil(B * b.c / (1.8 * M))), off = () => { G.pump?.setStream(false); G.set(null); app.sfx?.engine?.('vibro', 0); app.sfx?.engine?.('pump', 0); }; let shown = -1;
    const tip = (a, c) => { const [x, z] = toWorld(b, (long ? a : c) * b.c, (long ? c : a) * b.c); return new V(x, b.top + b.H * 0.8, z); };
    // (452: as the slab on the ground — bay after bay, the concrete where the stream falls; over an opening of it the stream is shut off)
    const way = bayWay(0, A * b.c, 0, B * b.c), XY = C.map(([i, j]) => (long ? [(i + 0.5) * b.c, (j + 0.5) * b.c] : [(j + 0.5) * b.c, (i + 0.5) * b.c])), lie = tongue(XY), dip = pokes(0, A * b.c, 0, B * b.c), touch = poked(dip), T1 = way.T + 0.5, NOSE = 240 * MM; let pu = 0;
    const grow = (list, now) => { for (const k of list) { const g = lie.k[k]; ch.h[k] = Math.max(ch.h[k], cap * (g >= 1 ? 1 : g * (2 - g))); ch.sm[k] = 0.35; } if (now) ch.show(app.wallView); };
    new FitJob(app, { steps: [[T1, (u) => {
      const [a, c] = way.at(u * T1), q = tip(a / b.c, c / b.c), over = beltContains(b, q.x, q.z); app.sfx?.engine?.('pump', 0.45); let p = null; if (over) p = streamAt(app, q, () => q.y); else { G.set('hose', q, 0); G.pump?.setStream(false); }
      if (p) { const [i, j] = toFrame(b, p[0], p[1]); grow(lie.to(long ? i : j, long ? j : i, Math.max(0, u - pu) * T1), false); } else lie.stop(); pu = u; if (Math.floor(u * T1 * 12) !== shown || u >= 1) { shown = Math.floor(u * T1 * 12); ch.show(app.wallView); }
    }], [0, () => off()], [0.9, (u) => grow(lie.rest(u), true)], [dip.T, (u) => { const p = dip.at(u * dip.T), q = tip(p.a / b.c, p.c / b.c), low = b.top + 40 * MM, hole = !beltContains(b, q.x, q.z), out = hole ? 1 : p.out; q.y = low + (b.top + b.H + 90 * MM - low) * out + NOSE; G.set('vibro', q, 0, true); app.sfx?.engine?.('vibro', u < 1 ? 0.35 : 0); touch(XY, u * dip.T, (k, v) => { ch.sm[k] = Math.max(ch.sm[k], 0.35 + 0.17 * v); }); if (Math.floor(u * dip.T * 12) !== shown || u >= 1) { shown = Math.floor(u * dip.T * 12); ch.show(app.wallView); } }],
      // (the 2 m straightedge: as many passes as the slab is wide, 1,8 m each; smooth only where it has been)
      [Math.max(3, rows * A * b.c / M / 3.4), (u) => { const S = ruleAt(u, rows), w = S.w, a = S.g * A; app.sfx?.engine?.('vibro', 0); G.set('screed', tip(a, B * (S.b + 0.5) / rows).setY(b.top + b.H), Math.atan2(long ? b.u[0] : -b.u[1], long ? b.u[1] : b.u[0])); for (let k = 0; k < n; k++) { const q = long ? C[k][1] : C[k][0], l = Math.floor(q / B * rows); if (S.has(l, (long ? C[k][0] : C[k][1]) / A)) ch.sm[k] = 0.9; } if (Math.floor(u * 40) !== shown || u >= 1) { shown = Math.floor(u * 40); ch.show(app.wallView); } app.sfx?.play?.('rake', { vol: 0.25, gap: 0.5 }); }], [0.1, () => off()]],
    onAbort: () => { off(); app.wallView.beltLive?.delete(b.id); app.wallView.fillDirty = true; }, commit: () => { off(); app.journal.act('slab-pour', {}, app.clock, () => ch.write(app)); } });
  }
  // the empty pallets piled up, ten high at most, as on site — not left all over the plot (the first empty one stays, the others onto it)
  get lone() { return this.app.objects.all('stock').filter((s) => !s.n && !s.lift && (s.e || 1) < 10).sort((a, b) => (b.e || 1) - (a.e || 1)); }
  tidy() {
    const app = this.app, O = app.objects, W = app.wallView, E = this.lone, plan = []; let to = E[0], e = to.e || 1; const put = new Map([[to, e]]);
    for (const s of E.slice(1)) { const k = s.e || 1; if (e + k > 10) { to = s; e = k; put.set(s, k); continue; } plan.push([s, to, e]); e += k; put.set(to, e); }
    const P = PALLETS.block, pw = (P.na * (P.L + 4) + 40) * MM, pd = (P.nc * (P.T + 4) + 40) * MM, wood = app.formView.boards.material, y = (s) => app.terrain.heightAt(s.x, s.z), parts = [], steps = [], box = (g, a, h, c, x, k, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(x, k * MM, z), wood); m.position.set(a, h * MM, c); m.castShadow = true; g.add(m); };
    app.journal.begin('pallet-move', {}, app.clock); const T = Math.min(0.45, 6 / Math.max(1, plan.length));
    for (const [s, t, at] of plan) { const g = new THREE.Group(); for (let l = 0; l < (s.e || 1); l++) { for (const c of [-1, 0, 1]) box(g, 0, l * 122 + 50, c * (pd / 2 - 50 * MM), pw, 100, 100 * MM); for (let i = 0; i < 8; i++) box(g, (i / 7 - 0.5) * (pw - 100 * MM), l * 122 + 111, 0, 100 * MM, 22, pd); }
      const A = new V(s.x, y(s), s.z), B = new V(t.x, y(t) + at * 122 * MM, t.z), y0 = s.yaw || 0, dy = Math.atan2(Math.sin((t.yaw || 0) - y0), Math.cos((t.yaw || 0) - y0)), up = Math.max(A.y, B.y) + 0.3 * M; g.position.copy(A); g.rotation.y = y0; parts.push(g);
      const D = Math.hypot(B.x - A.x, B.z - A.z) / M; steps.push([Math.max(T, D / 14), (u) => { const v = ease(Math.max(0, Math.min(1, (u - 0.15) / 0.65))); g.position.set(A.x + (B.x - A.x) * v, u < 0.15 ? A.y + (up - A.y) * u / 0.15 : u > 0.8 ? up + (B.y - up) * (u - 0.8) / 0.2 : up, A.z + (B.z - A.z) * v); g.rotation.y = y0 + dy * v; if (u >= 1) app.sfx?.play?.('plank', { vol: 0.6, at: g.position }); }]); }
    for (const [s] of plan) O.remove(s.id);
    new FitJob(app, { steps, parts, onAbort: () => app.journal.cancel(), cleanup: () => { W.dirty = true; }, commit: () => { for (const [s, k] of put) if ((s.e || 1) !== k) O.update(s.id, { e: k }); app.journal.commit(app.clock); } });
  }
  // the pallets bought as they go; no room / no spot in view: by the pallets already there
  stock(n) {
    const B = this.app.budget, app = this.app; if (!B.on) return true;
    for (let k = 0; k < 6 && B.stockOf('block') < n; k++) { if (B.money + this.credit < PALLETS.block.usd) return false; const was = B.stockOf('block'); if (B._spot()) B.buy('block'); if (B.stockOf('block') <= was) { const s = app.objects.all('stock').find((q) => q.kind === 'block'); app.journal.act('buy-pallet', { kind: 'block' }, app.clock, () => { if (s) app.objects.update(s.id, { n: s.n + PALLETS.block.n }); else app.objects.add({ type: 'stock', kind: 'block', x: 12 * M, z: 0, yaw: 0, n: PALLETS.block.n }); B._pay([{ usd: PALLETS.block.usd, what: PALLETS.block.name }], null); }); } }
    return B.stockOf('block') >= n;
  }
  // a course: a pair of hands to each wall — the corner blocks first, then from the corner on, each let down slowly onto its glue with a
  // little list, two blows home (the realist, 424: T 0,6 s; it touches 3,5 mm high, the last 30 mm at 0,3 m/s; the sound at the contact);
  // the glue spread ahead; the lintels before the blocks beside them
  course(us0, ls) {
    const app = this.app, W = app.wallView, H = app.handTools.tools.mallet, T = 0.6;
    const by = new Map(); for (const u of us0) { const k = WALL.get(u) || (Math.abs(u.q[1]) > 0.3 ? 'x' + Math.round(u.p[0] / M * 4) : 'z' + Math.round(u.p[2] / M * 4)); (by.get(k) || by.set(k, []).get(k)).push(u); }
    const groups = [...by.values()].map((g, k) => { const X = Math.abs(g[0].q[1]) < 0.3; g.sort((a, b) => (X ? a.p[0] - b.p[0] : a.p[2] - b.p[2]) * (k % 2 ? 1 : -1)); return g.length > 2 ? [g[0], g.at(-1), ...g.slice(1, -1)] : g; }), us = groups.flat(), n = us.length, row0 = us[0]?.row % 100 === 0;
    const geo = W.blocks.geometry.clone(), hs = W.blocks.geometry.attributes.aHome.itemSize; for (const [k, w] of [['aGlue', 4], ['aHome', hs]]) geo.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(n * w), w));
    const I = new THREE.InstancedMesh(geo, W.blocks.material, n), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Quaternion(), c = new THREE.Color(); I.castShadow = I.receiveShadow = true; I.frustumCulled = false;
    const pos = us.map((u) => new V(...u.p)), sc = us.map((u) => new V(...u.s)), qs = us.map((u) => new THREE.Quaternion(...u.q)), zero = new THREE.Matrix4().makeScale(0, 0, 0), ax = new V(0, 0, 1), glue = glueOf([...app.objects.all('unit'), ...us]);
    us.forEach((u, i) => { I.setColorAt(i, aacTint(c, u.sd, 0)); geo.attributes.aGlue.array.set(glue.get(u) || [0, 0, 0, 0], i * 4); homeOf(pos[i], qs[i], u.sd, geo.attributes.aHome.array, i * hs); I.setMatrixAt(i, zero); });
    const lm = ls.map((u) => { const b = new THREE.Mesh(new THREE.BoxGeometry(...u.s), new THREE.MeshStandardMaterial({ color: 0x8b8984, roughness: 0.92 })); b.quaternion.set(...u.q); b.castShadow = true; b.visible = false; return b; });
    // (the tools: a mallet to each pair of hands; its glue — three blocks of it ahead)
    const tools = groups.map(() => { const g = H.g.clone(true); g.traverse((o) => { if (o.isMesh) o.userData = { ...o.userData, keepGeo: true }; }); g.visible = false; g.matrixAutoUpdate = true; return g; });
    const gh = (row0 ? 18 : 2.5) * MM, gm = new THREE.MeshStandardMaterial({ color: row0 ? 0x8a857b : 0x3b3b3c, roughness: 0.85 }), beds = us.map((u, i) => { const b = new THREE.Mesh(new THREE.BoxGeometry(sc[i].x * 0.99, gh, sc[i].z * 0.93), gm); b.position.set(pos[i].x, pos[i].y - sc[i].y / 2 - (row0 ? 9 : 0) * MM, pos[i].z); b.quaternion.copy(qs[i]); b.visible = false; return b; });
    const hi = (row0 ? 7 : 3.5) * MM, set = (i, w) => {
      // (down 260 mm: fast, then the last 30 at a third of a metre a second; a blow at 0,62 and at 0,84)
      const y = w < 0.36 ? lerp3(260, 30, ease2(w / 0.36)) * MM + hi : w < 0.52 ? 30 * MM * (1 - (w - 0.36) / 0.16) + hi : w < 0.62 ? hi : w < 0.84 ? hi * 0.5 : 0, tilt = (w < 0.52 ? 0.04 * (1 - w * 1.4) + 0.007 : w < 0.62 ? 0.007 : w < 0.84 ? 0.003 : 0) * (i % 2 ? 1 : -1);
      q.copy(qs[i]).multiply(e.setFromAxisAngle(ax, tilt)); I.setMatrixAt(i, m.compose(pos[i].clone().setY(pos[i].y + y), q, sc[i])); };
    const st = new Int8Array(n), total = Math.max(0, ...groups.map((g) => g.length)) * T, first = []; let k0 = 0; for (const g of groups) { first.push(k0); k0 += g.length; }
    const steps = [];
    ls.forEach((u, i) => { const T1 = u.s[0] > 2.3 * M ? 1.8 : 1.1; steps.push([T1, (v) => { const b = lm[i], d = v < 0.7 ? lerp3(500, 50, ease2(v / 0.7)) : 50 * (1 - (v - 0.7) / 0.3); b.visible = true; b.position.set(u.p[0], u.p[1] + d * MM, u.p[2]); if (v >= 1) app.sfx?.play?.('stone', { at: b.position }); }]); });
    steps.push([total, (u) => {
      const now = u * total / T;
      groups.forEach((g, h) => {
        const a = first[h], z = a + g.length, f = Math.min(now, g.length), j = Math.min(z - 1, a + Math.floor(f)), w = u >= 1 ? 1 : Math.min(1, f - (j - a)), idle = f >= g.length;
        for (let i = a; i < j; i++) if (st[i] < 3) { set(i, 1); st[i] = 3; } if (st[j] < 3) { set(j, w); if (w >= 1) st[j] = 3; }
        for (let i = a; i < z; i++) beds[i].visible = i >= j && i <= j + 2 && st[i] < 3;
        const G = tools[h]; G.visible = w > 0.5 && !idle && u < 1; const blow = [0.62, 0.84], nx = w < 0.73 ? 0 : 1, away = Math.min(1, Math.abs(w - blow[nx]) / 0.1);
        if (G.visible) { G.quaternion.copy(qs[j]).multiply(e.setFromAxisAngle(XA, -Math.PI / 2)); G.position.set((nx ? 0.28 : -0.28) * sc[j].x, sc[j].y / 2 + away * away * 95 * MM, 0).applyQuaternion(qs[j]).add(pos[j]); }
        for (const [k, at, snd] of [[1, 0.52, 'block'], [2, 0.62, 'mallet'], [4, 0.84, 'mallet']]) if (w >= at && !(hitOf[j] & k)) { hitOf[j] |= k; if (h < 2) app.sfx?.play?.(snd, { at: pos[j], vol: k === 1 ? 0.35 : 0.42, gap: 0.05 }); }
      });
      I.instanceMatrix.needsUpdate = true;
    }]);
    const hitOf = new Uint8Array(n);
    new FitJob(app, { steps, parts: [I, ...lm, ...tools, ...beds], cleanup: () => { I.dispose?.(); }, commit: () => app.journal.act('crew-course', { row: us[0]?.row }, app.clock, () => { for (const u of us) { app.budget.take('block', { x: u.p[0], z: u.p[2] }); app.objects.add(u); } for (const u of ls) app.objects.add(u); }) });
  }
  // taps of a tool round a ring beam, then what they did is there
  taps(b, tool, dur, commit, snd, all = false) {
    const app = this.app, E = boardsOf(b), pts = []; for (const [s0, t0, s1, t1] of E) for (const f of [0.15, 0.5, 0.85]) { const [x, z] = toWorld(b, s0 + (s1 - s0) * f, t0 + (t1 - t0) * f); pts.push(new V(x, b.top + b.H, z)); } if (all) { pts.length = 0; for (let j = 1; j < 6; j++) for (let i = 1; i < 7; i++) { const [x, z] = toWorld(b, b.ni * b.c * (j % 2 ? i : 7 - i) / 7, b.nj * b.c * j / 6); if (beltContains(b, x, z)) pts.push(new V(x, b.top + b.H * 0.8, z)); } } let k = -1;
    new FitJob(app, { steps: [[dur, (u) => { const f = u * pts.length * 0.999, i = Math.floor(f); app.handTools.set(tool, pts[i], UP, null, Math.abs(Math.sin((f - i) * Math.PI)) * 0.6); if (i !== k) { k = i; app.sfx?.play?.(snd === 'wire' ? 'wire' : 'hammer_nail', { at: pts[i], vol: 0.6, gap: 0.08 }); } }]], commit });
  }
  beltForm(rec) {
    const app = this.app, wood = app.formView.boards.material, parts = [], steps = [];
    for (const [s0, t0, s1, t1, ns, nt] of boardsOf(rec)) { const [x0, z0] = toWorld(rec, s0, t0), [x1, z1] = toWorld(rec, s1, t1), [nx, nz] = [rec.u[0] * ns - rec.u[1] * nt, rec.u[1] * ns + rec.u[0] * nt], len = Math.hypot(x1 - x0, z1 - z0); const b = new THREE.Mesh(new THREE.BoxGeometry(len, rec.H + 60 * MM, 25 * MM), wood); b.position.set((x0 + x1) / 2 + nx * 13 * MM, rec.top + rec.H / 2 - 30 * MM, (z0 + z1) / 2 + nz * 13 * MM); b.rotation.y = Math.atan2(-(z1 - z0), x1 - x0); b.visible = false; b.castShadow = true; parts.push(b); const y = b.position.y; steps.push([0.35, (u) => { b.visible = true; b.position.y = y + (1 - ease(u)) * 350 * MM; app.handTools.set('hammer', new V(x0 + (x1 - x0) * u, y, z0 + (z1 - z0) * u), new V(nx, 0, nz), null, Math.abs(Math.sin(u * 12)) * 0.6); if (u >= 1) app.sfx?.play?.('hammer_nail', { at: b.position }); }]); }
    new FitJob(app, { steps, parts, commit: () => app.journal.act('belt-form', {}, app.clock, () => app.objects.add({ ...rec, id: undefined })) });
  }
  // the anchor studs for the wall plate, tied to the cage before the pour (М12 by belt.js: 300 from the corners, ≤ 1 m apart) — one after another
  studsIn(b) {
    const app = this.app, S0 = beltStuds(b), parts = [], steps = [], geo = new THREE.CylinderGeometry(6 * MM, 6 * MM, b.H + 160 * MM, 8), hook = new THREE.CylinderGeometry(6 * MM, 6 * MM, 60 * MM, 8), mat = app.wallView.studs.material, y0 = b.top + 40 * MM, yaw = Math.atan2(-b.u[1], b.u[0]);
    for (const [s, t] of S0) {
      const [x, z] = toWorld(b, s, t), g = new THREE.Group(), m = new THREE.Mesh(geo, mat), h = new THREE.Mesh(hook, mat); m.position.y = (b.H + 160 * MM) / 2; h.rotation.z = Math.PI / 2; h.position.x = 30 * MM; m.castShadow = true; g.add(m, h); g.rotation.y = yaw; g.position.set(x, y0, z); g.visible = false; parts.push(g); let said = false;
      steps.push([0.3, (u) => { g.visible = true; g.position.y = y0 + (1 - ease(Math.min(1, u / 0.45))) * 260 * MM; if (u > 0.45) { if (!said) { said = true; app.sfx?.play?.('wire', { at: g.position, vol: 0.6 }); } app.handTools.set('hook', new V(x, b.top + b.H - 45 * MM, z), UP, null, Math.abs(Math.sin((u - 0.45) * 11)) * 0.6); } }]);
    }
    new FitJob(app, { steps, parts, commit: () => app.journal.act('belt-studs', {}, app.clock, () => app.objects.update(b.id, { studs: S0 })) });
  }
  beltPour(b) {
    const app = this.app, ch = new BeltChannel(app, b), G = app.concreteGear, n = ch.h.length, cap = b.H / MM, mid = [b.ni / 2, b.nj / 2], ang = ch.P.cells.map(([i, j]) => round1(i - mid[0], j - mid[1], mid[0], mid[1])), ord = ang.map((a, i) => [a, i]).sort((x, y) => x[0] - y[0]);
    const off = () => { G.pump?.setStream(false); G.set(null); app.sfx?.engine?.('pump', 0); };
    new FitJob(app, { steps: [[Math.max(5, 2 * (b.ni + b.nj) * b.c / M / 2.2), (u) => {   // (no faster than the hose is walked, 452)
      const f = u * 1.06; for (let k = 0; k < n; k++) { const g = Math.max(0, Math.min(1, (f - ang[k]) / 0.06)); if (g > 0) { ch.h[k] = Math.max(ch.h[k], cap * (u >= 1 ? 1 : g)); ch.sm[k] = g >= 1 ? 0.8 : 0.4; } } ch.show(app.wallView);
      const at = ord[Math.min(n - 1, Math.max(0, ord.findIndex((q) => q[0] >= Math.min(0.999, f - 0.02))))], q = at && ch.point(at[1]); if (q && u < 1) { G.set('hose', q, 0); app.sfx?.engine?.('pump', 0.4); if (G.pump?.ready) G.pump.setStream(true, () => q.y, app.clock, 1 / 40); }
    }], [0.2, () => off()], [1.3, (u) => { const at = ord[Math.min(n - 1, Math.floor(u * n))], q = ch.point(at[1]); G.set('ktrowel', q, u * 6.28); if (u >= 1) for (let k = 0; k < n; k++) ch.sm[k] = 1; }], [0.1, () => off()]], onAbort: () => { off(); app.wallView.beltLive?.delete(b.id); app.wallView.fillDirty = true; }, commit: () => { off(); app.journal.act('belt-pour', {}, app.clock, () => ch.write(app)); } });
  }

  // ---- the roof ------------------------------------------------------------------------------------------------
  roofRec(p) { return this.app.objects.all('proof').find((r) => r.wings.some((w) => Math.abs(w.cx - p.cx * M) < p.a / 2 * M && Math.abs(w.cz - p.cz * M) < p.b / 2 * M)) || null; }
  // a flat roof: the slab under it, its record
  flatRec(p) { if (p.slab) { const b = this.app.objects.get(p.slab), rec = b && this.app.objects.all('roof').find((q) => q.slab === b.id); return b?.stripped ? { b, rec, id: rec?.id } : null; } const P = this.pieces(p, []), n = P && floorsOf(p).length; if (!P) return null; const Q = this.slabsAt(P.floors[n - 2]?.wt ?? -1, p), R = this.app.objects.all('roof'), rf = (b) => R.find((q) => q.slab === b.id), b = Q.find((q) => !FLAT.every(([k]) => rf(q)?.[k]?.length)) || Q[0]; if (!b || !(b.fill >= 0.95)) return null; const rec = rf(b); return { b, rec, id: rec?.id }; }
  // its layers: the rolls strip by strip, the boards row by row (each strip a rectangle of the slab's frame, laps as rolled)
  _flat(p) {
    const app = this.app, R = this.flatRec(p); if (!R) return null; const { b } = R, area = roofArea(b, app.objects.all('unit')), [i0, j0, i1, j1] = area.bbox, c = b.c, X0 = i0 * c, Z0 = j0 * c, X1 = i1 * c, Z1 = j1 * c, layer = FLAT.find(([k]) => !R.rec?.[k]?.length); if (!layer || !(area.n > 0)) return null; const [k, ru, en, wide, lap, len, snd] = layer, list = [];
    // (a parapet right across it — the walls between a row's sections, 446: each field laid on its own, up to its walls)
    const F = []; for (let i = i0; i < i1; i++) { let on = false; for (let j = j0; j < j1 && !on; j++) on = area.on(i, j); if (!on) continue; if (F.length && F.at(-1)[1] === i * c) F.at(-1)[1] = (i + 1) * c; else F.push([i * c, (i + 1) * c]); }
    // (the boards' joints broken: every other row half a board on, no end piece under 200; the tapered ones off the insulation's joints both ways — the realist, 425)
    for (const [X0, X1] of F) { const cutOf = (o) => { for (let q = 0; q < 5; q++) { const e = ((X1 - X0) / MM + o) % len; if (e < 1 || e >= 200) break; o = (o + 200) % len; } return o; }, zOff = k === 'wedge' ? 350 * MM : 0; let row = 0;
    for (let z = Z0 - zOff; z < Z1 - 30 * MM; z += (wide - lap) * MM, row++) { const za = Math.max(Z0, z), z1 = Math.min(Z1, z + wide * MM); if (len) { for (let x = X0 - cutOf((k === 'wedge' ? 400 : 0) + (row % 2 ? len / 2 : 0)) * MM; x < X1 - 5 * MM; x += len * MM) if (x + len * MM > X0 + 5 * MM) list.push([Math.max(X0, x), za, Math.min(X1, x + len * MM), z1, x, z]); } else list.push([X0, za, X1, z1]); if (z1 >= Z1 - 1e-9) break; } }
    return this.rain('roof') || [L(ru, en), () => {
      const base = R.rec || { slab: b.id, vap: [], xps: [], wedge: [], memS: [], copS: [], grav: [] }, W = app.wallView, per = len ? Math.max(1, Math.ceil(list.length / 26)) : 1, steps = [], got = [], O = app.objects, mid = (q) => { const [x, z] = toWorld(b, (q[0] + q[2]) / 2, (q[1] + q[3]) / 2); return new V(x, b.top + b.H + 0.2 * M, z); };
      app.journal.begin('roof-' + k, {}, app.clock); let id = R.id; if (!id) id = O.add({ type: 'roof', ...base }).id;
      let cop = [], upS = 0; const show = (rects) => { O.update(id, { [k]: rects, ...(k === 'wedge' && !base.drain ? { drain: [(F[0][0] + F[0][1]) / 2, (Z0 + Z1) / 2], ...(F.length > 1 ? { drains: F.map(([a, b2]) => [(a + b2) / 2, (Z0 + Z1) / 2]) } : {}) } : {}), ...(k === 'memS' ? { mem: 'graphite', upS, copS: cop, cop: 'ral7016' } : {}) }); W.roofDirty = true; };
      for (let i = 0; i < list.length; i += per) { const q = list.slice(i, i + per); if (len) steps.push([0.22, (u) => { if (u >= 1) { got.push(...q); show(got.slice()); app.sfx?.play?.(snd, { vol: 0.5, gap: 0.08, at: mid(q[0]) }); } }]); else { let h = -1; steps.push([0.9, (u) => { const e = Math.ceil(u * 6); if (e > h && e > 0) { h = e; const r1 = [...q[0]]; r1[2] = r1[0] + (r1[2] - r1[0]) * e / 6; show([...got, r1]); app.sfx?.play?.(snd, { vol: 0.5, gap: 0.15, at: mid(q[0]) }); } if (u >= 1 && !got.includes(q[0])) got.push(q[0]); }]); } }
      // (the copings last, onto the membrane turned over the parapet: pieces of 2 m, one by one)
      if (k === 'memS') for (let d = 1; d <= 4; d++) steps.push([0.5, (u) => { if (u >= 1) { upS = d; show(list); app.sfx?.play?.('fabric', { vol: 0.5, gap: 0.2 }); } }]);   // (first turned up the parapet, a side at a time)
      if (k === 'memS') for (const l of parapetLines(b, O.all('unit'))) { const D = Math.hypot(l.p1[0] - l.p0[0], l.p1[1] - l.p0[1]), n = Math.max(1, Math.ceil(D / (2 * M) - 0.05)), at = (f) => [l.p0[0] + (l.p1[0] - l.p0[0]) * f, l.p0[1] + (l.p1[1] - l.p0[1]) * f]; for (let i = 0; i < n; i++) steps.push([0.35, (u) => { if (u >= 1) { cop = [...cop, [...at(i / n), ...at((i + 1) / n), l.y, l.w]]; show(list); const [x, z] = at((i + 0.5) / n); app.sfx?.play?.('sheet', { vol: 0.5, gap: 0.1, at: new V(x, l.y, z) }); } }]); }
      new FitJob(app, { steps, onAbort: () => { app.journal.cancel(); W.roofDirty = true; }, commit: () => { cop = 'all'; upS = null; show(list); app.journal.commit(app.clock); } });
    }];
  }
  _roof(r) {
    const app = this.app, p = this.spec(), O = app.objects; if (!p) return null; if (p.roof.style === 'flat') return this._flat(p); const f = this.roofRec(p), RW = app.wallTool.proof;
    if (!f) {
      const top = this.pieces(p, [])?.wt ?? p.wt ?? 0, H = findHouse(app, new V(p.cx * M, top, p.cz * M)); if (!H) return null; const O0 = RW.opts(null), rec = { type: 'proof', ...H, ...O0, style: p.roof.style, pitch: p.roof.pitch || 30, cover: { ...O0.cover, ...(p.col === 'anth' ? { kind: 'seam', col: 'ral7016' } : {}) }, po: 0, done: { plate: true }, ...(p.roof.style === 'hip' ? {} : { gable: 0 }) };
      return this.rain('roof') || [L('Мауэрлат на пояс', 'The wall plate'), () => {
        // (four beams, one after another, let down and screwed to the belt's studs)
        const w = H.wings[0], hA = w.A - H.T / 2, hB = w.B - H.T / 2, P2 = (a, b, y) => new V(w.cx + w.ux * a - w.uz * b, H.y0 + y * MM, w.cz + w.uz * a + w.ux * b), E = [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]].map((q) => [P2(q[0] * hA, q[1] * hB, 75), P2(q[2] * hA, q[3] * hB, 75)]), parts = [], steps = [];
        for (const [A, B] of E) { const len = A.distanceTo(B), b = new THREE.Mesh(new THREE.BoxGeometry(len, 150 * MM, 150 * MM), app.formView.boards.material); b.position.copy(A).lerp(B, 0.5); b.rotation.y = Math.atan2(-(B.z - A.z), B.x - A.x); b.castShadow = true; b.visible = false; parts.push(b); const y = b.position.y; steps.push([0.6, (u) => { b.visible = true; b.position.y = y + 400 * MM * (1 - ease(u)); if (u >= 1) app.sfx?.play?.('plank', { at: b.position }); }]); const near = O.all('belt').filter((q) => q.studs?.length && Math.abs(q.top + q.H - H.y0) < 40 * MM).flatMap((q) => q.studs.map(([s, t]) => toWorld(q, s, t))).map(([x, z]) => { const q = new V(x, A.y, z), g = B.clone().sub(A), f = q.clone().sub(A).dot(g) / g.lengthSq(); return [f, A.clone().addScaledVector(g, f).distanceTo(q)]; }).filter(([f, d]) => f > -0.05 && f < 1.05 && d < 120 * MM).map(([f]) => f).sort((p, q) => p - q);
          const k = near.length || Math.max(3, Math.round(len / (0.95 * M))), pl = near.length ? near : Array.from({ length: k }, (_, i) => (i + 0.5) / k);   // (a nut on each stud; an old belt without them — anchors)
          steps.push([k * 0.16, (u) => { const f = Math.min(k - 1, Math.floor(u * k)), at = A.clone().lerp(B, pl[f]).setY(y + (near.length ? 95 : 75) * MM); app.handTools.set('driver', at, UP, null, u * 200); app.sfx?.engine?.('fit-driver', u < 0.95 ? 0.12 : 0, 6); }]); }
        new FitJob(app, { steps, parts, commit: () => app.journal.act('proof-plate', {}, app.clock, () => O.add(rec)) }); }];
    }
    const say = { hips: L('Диагональные стропила', 'Hip rafters'), joists: L('Лаги перекрытия', 'Ceiling joists'), ridge: L('Коньковый прогон', 'The ridge purlin'), frame: L('Стропила', 'Rafters'), memb: L('Мембрана', 'The membrane'), battens: L('Обрешётка', 'Battens'), cover: L('Листы кровли', 'The roof sheets'), trim: L('Конёк и планки', 'The ridge and the trims') };
    if (f.gable === 0) return this.rain('mason') || [L('Кладут фронтоны', 'Laying the gables'), () => this.gables(f)];
    const k = stepsOf(f).slice(1).find((q) => f.done?.[q] !== true && !(q === 'memb' && r.bad.includes('memb'))); if (!k) return null;
    return this.rain('roof') || [say[k], () => this.roofStage(f, k)];
  }
  live(f, l) { const W = this.app.wallView; W.liveProof = l ? { ...l, id: f.id } : null; W.proofDirty = true; }
  // the gables, course by course, cut to the slope
  gables(f) {
    const app = this.app, S0 = f.wings.map((w) => [w, wingShape(f, w)]), tops = ([w, q]) => Math.max(...[[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, d]) => q.top(a * w.A, d * w.B))) - f.y0, n = Math.max(3, Math.ceil(Math.max(...S0.map(tops)) / (253 * MM))), steps = [];
    // (the runs of a course: each wing's free ends; a mono-pitch roof — its high wall from end to end first, the ends rising to it)
    const lay = (sh, P, t, i, last) => steps.push([t, (u) => { const [a, b, c] = sh.W(...P(u), f.y0 + (i - 0.5) * 253 * MM); app.handTools.set('mallet', new V(a, b + 0.13 * M, c), UP, null, Math.abs(Math.sin(u * Math.PI * Math.max(2, Math.round(t / 0.2)))) * 0.6); app.sfx?.play?.('block', { at: { x: a, y: b, z: c }, vol: 0.45, gap: 0.2 }); if (u >= 1 && last) this.live(f, { gable: i * 253 * MM }); }]);
    for (let i = 1; i <= n; i++) { const L0 = []; for (const [w, sh] of S0) { const q = i / Math.ceil(tops([w, sh]) / (253 * MM)); if (q > 1.001) continue;
      if (sh.mono) { const h = w.md === 1 ? -1 : 1; L0.push([sh, (u) => [(u * 2 - 1) * w.A, h * (w.B - f.T / 2)], 0.7]); for (const s of [-1, 1]) L0.push([sh, (u) => [s * (w.A - f.T / 2), h * w.B * (-1 + 2 * Math.min(0.95, q) + (2 - 2 * Math.min(0.95, q)) * u)], 0.25]); continue; }
      sh.ends.forEach((e, k) => { if (e !== 'gable') return; const s = k ? 1 : -1, half = Math.max(0.2 * M, w.B * (1 - q)); L0.push([sh, (u) => [s * (w.A - f.T / 2), (u * 2 - 1) * half], 0.35]); }); }
      if (!L0.length) L0.push([S0[0][1], (u) => [0, u * 0.1 * M], 0.2]); L0.forEach(([sh, P, t], j) => lay(sh, P, t, i, j === L0.length - 1)); }
    new FitJob(app, { steps, cleanup: () => this.live(f, null), commit: () => app.journal.act('proof-gable', {}, app.clock, () => { app.objects.update(f.id, { gable: null }); this.gablePay(f); }) });
  }
  gablePay(f) { const B = this.app.budget; let v = 0; for (const w of f.wings) { const q = wingShape(f, w); v += (q.mono ? 4 * w.B * w.B * q.tn + 4 * w.A * w.B * q.tn : w.B * w.B * q.tn * q.ends.filter((e) => e === 'gable').length) / M / M * 0.3; } if (B.on) B._pay([{ usd: v / 0.045 / PALLETS.block.n * PALLETS.block.usd, what: PALLETS.block.name }], null); }
  // a stage of the roof as it is done: the joists, the rafters along the ridge; the hip rafters one by one; the membrane in rolls from the eave
  // up; the battens from the eave up; the sheets one by one along the eave, a slope at a time (the realist, 424)
  roofStage(f, k) {
    const app = this.app, steps = [], parts = [], done = f.done || {}, list = [], ham = (at, d, tool = 'hammer', n = UP) => [d, (u) => { app.handTools.set(tool, at, n, null, tool === 'driver' ? u * 50 : Math.abs(Math.sin(u * Math.PI * 2)) * 0.6); if (tool === 'driver') app.sfx?.engine?.('fit-driver', u < 0.9 ? 0.1 : 0, 6); else if (u >= 1) app.sfx?.play?.('hammer_nail', { at, vol: 0.7 }); }], show = (snd, make) => [0.02, (u) => { if (u < 1) return; make(); this.live(f, { done: { ...done, [k]: list.slice() } }); app.sfx?.play?.(snd, { vol: 0.6, gap: 0.08 }); }];
    const INF = 1e6;
    f.wings.forEach((w, wi) => {
      const sh = wingShape(f, w), a0 = sh.lo, a1 = sh.hi, PL = planes(f, w, sh);
      if (k === 'hips') { for (const e of [0, 1]) if (sh.ends[e] === 'hip') for (const sd of [0, 1]) { const sa = e ? 1 : -1, s = sd ? 1 : -1, lo = [sa * w.A * 0.97, s * w.B * 0.97], up = [sa * (sh.Ra - sh.R), 0], P = ([a, d]) => new V(...sh.W(a, d, sh.top(a, d))); steps.push(show('plank', () => list.push(e * 2 + sd)), ham(P(lo), 0.36), ham(P(up), 0.36)); } return; }
      if (k === 'ridge' || k === 'trim') { steps.push([0.02, (u) => { if (u >= 1) { this.live(f, { done: { ...done, [k]: true } }); app.sfx?.play?.('plank'); } }]); for (let i = 0; i < 5; i++) { const a = a0 + (a1 - a0) * (0.15 + 0.7 * i / 4); steps.push(ham(new V(...sh.W(a, 0, sh.top(a, 0) + 30 * MM)), 0.35, k === 'trim' ? 'driver' : 'hammer')); } return; }
      if (k === 'joists' || k === 'frame') { const n = Math.max(4, Math.round((a1 - a0) / (0.6 * M))); for (let i = 1; i <= n; i++) { const a = a0 + (a1 - a0) * i / n, am = a0 + (a1 - a0) * (i - 0.5) / n; steps.push(show('plank', () => { list[0] = [wi, a0, a]; }));
        for (const s of [-1, 1]) { const q = new V(...(k === 'joists' ? sh.W(am, s * (w.B - f.T / 2), f.y0 + 250 * MM) : sh.W(am, s * w.B * 0.95, sh.top(am, s * w.B * 0.95)))); steps.push(ham(q, 0.17)); } } return; }
      for (const P of PL) {
        const F = frameOf(sh, P), xs = [P.xa(0), P.xa(P.L), P.xb(0), P.xb(P.L)], x0 = Math.min(...xs), x1 = Math.max(...xs), pt = (x, t) => F.pt(Math.max(P.xa(t), Math.min(P.xb(t), x)), t, 60 * MM);
        // (the membrane: roll by roll from the eave up, one way and back, each stapled into every rafter under it)
        if (k === 'memb') {
          const wins = app.objects.all('rwin').filter((q) => q.host === f.id && !q.flat); let under = null;
          membRows(P).forEach(([t0, t1], j) => { const e = [wi, x0, x1, P.key, t0, t1, true]; under = membRoll(app, { roof: f, wi, f: sh, P, span: [x0, x1, t0, t1], wins, back: j % 2 > 0, under, done: () => { list.push(e); this.live(f, { done: { ...done, [k]: list.slice() } }); } }); parts.push(...under.parts); under.parts.forEach((q) => { q.visible = false; }); const [D, go] = under.step, own = under.parts; let on = false; steps.push([D, (u) => { if (!on) { on = true; own.forEach((q) => { q.visible = true; }); } go(u); }]); });
        }
        else if (k === 'battens') { const m = Math.max(3, Math.ceil(P.L / (0.7 * M))); let id = -1; for (let i = 1; i <= m; i++) { const te = P.L * i / m; steps.push(show('plank', () => { if (id < 0) id = list.push(null) - 1; list[id] = [wi, x0, x1, P.key, 0, i === m ? INF : te]; })); for (const s of [0.25, 0.75]) steps.push(ham(pt(P.xa(te) + (P.xb(te) - P.xa(te)) * s, te - 0.3 * M), 0.13, 'hammer', F.n)); } }
        else {
          // (the drip edge first, screwed to the battens along the eave: the sheets go over its flange)
          if (P.xb(0) - P.xa(0) > 100 * MM) { const n = Math.min(5, Math.max(3, Math.round((P.xb(0) - P.xa(0)) / (2 * M)))); for (let i = 0; i < n; i++) steps.push(ham(F.pt(P.xa(0) + (P.xb(0) - P.xa(0)) * (i + 0.5) / n, 60 * MM, 75 * MM), 0.2, 'driver', F.n)); }
          const W1 = 1100 * MM, m = Math.max(2, Math.ceil((x1 - x0) / W1)); let id = -1; for (let i = 1; i <= m; i++) { const xe = Math.min(x1, x0 + i * W1), xm = xe - W1 / 2; steps.push(show('sheet', () => { if (id < 0) id = list.push(null) - 1; list[id] = [wi, x0, i === m ? x1 + M : xe, P.key, 0, INF]; }), ham(pt(xm, P.L * 0.15), 0.17, 'driver', F.n), ham(pt(xm, P.L * 0.55), 0.17, 'driver', F.n)); } }
      }
    });
    new FitJob(app, { steps, parts, cleanup: () => { this.live(f, null); app.sfx?.engine?.('fit-driver', 0); }, commit: () => { const r = app.objects.get(f.id); if (r) app.journal.act('proof-' + k, {}, app.clock, () => app.objects.update(f.id, { done: { ...r.done, [k]: true } })); } });
  }

  // ---- the windows, the door, the gate -------------------------------------------------------------------------
  missingWins(p) { const app = this.app, P = p.wins ? p : this.pieces(p); if (!P) return p.ops.filter((o) => o.key); return P.wins.filter((w) => !app.objects.all('window').some((o) => Math.hypot(o.x - w.x, o.z - w.z) < 0.4 * M && Math.abs(o.y - w.y) < 1.2 * M)); }
  _window(r) {
    const app = this.app, p = this.spec(); if (!p) return null; const all = p.ops.filter((o) => o.key).length, left = this.missingWins(p).sort((a, b) => secOf(p, a.x) - secOf(p, b.x)), w = left[0]; if (!w) return null; const n = [Math.sin(w.yaw), Math.cos(w.yaw)];
    // (seen from the side it is fitted on — unless the finger has just turned the camera)
    if (performance.now() - this.touchT > 4000) { const g = app.rig.goal, to = w.yaw + 0.45; g.yaw += Math.atan2(Math.sin(to - g.yaw), Math.cos(to - g.yaw)); }
    return this.rain('tape') || [L(`Ставят ${all - left.length + 1} из ${all}`, `Fitting ${all - left.length + 1} of ${all}`), () => {
      const W = app.wallView, ux = Math.cos(w.yaw), uz = -Math.sin(w.yaw), out0 = new V(n[0], 0, n[1]), hw = w.w / 2 * MM, big = w.w >= 1900, F1 = this.pieces(p)?.floors?.[1], side = (p.storeys || 1) > 1 && F1 && w.y > F1.y0 - 0.1 * M ? -1 : 1, D = side * 700 * MM, out = out0.multiplyScalar(side);   // (above the ground floor: from the room, nobody stands outside at 4 m)
      W.liveWin = { ...w, x: w.x + n[0] * D, z: w.z + n[1] * D }; W.dirty = true;
      const grp = () => W._win?.get('live')?.group, put = (d, up, tilt) => { const g = grp(); if (g) { g.position.set(w.x + n[0] * d, w.y + up, w.z + n[1] * d); g.rotation.set(tilt, w.yaw, 0, 'YXZ'); } };
      // (carried in leaning 5° to the fitter, its foot on two blocks first, then stood up into the plane; the level; the screws sideways through the frame)
      const m = Math.max(2, Math.ceil((w.h - 340) / 700) + 1), fix = []; for (const s of [-1, 1]) for (let i = 0; i < m; i++) fix.push([s, 170 + (w.h - 340) * i / (m - 1)]);
      new FitJob(app, { steps: [[big ? 2.1 : 1.5, (u) => { const a = Math.min(1, u / 0.72), d = D * (1 - a) * (1 - a * 0.35); put(d, 25 * MM * (1 - Math.max(0, (u - 0.6) / 0.15 > 1 ? 1 : (u - 0.6) / 0.15)), side * 0.09 * (1 - ease(Math.max(0, Math.min(1, (u - 0.72) / 0.28))))); if (u >= 1) app.sfx?.play?.('plank', { vol: 0.6 }); }],
        [0.5, () => { put(0, 0, 0); app.handTools.set('level', new V(w.x + n[0] * side * 40 * MM, w.y + 60 * MM, w.z + n[1] * side * 40 * MM), UP, out); }],
        ...fix.map(([s, y]) => [0.26, (u) => { const at = new V(w.x + ux * s * (hw - 55 * MM) + n[0] * side * 45 * MM, w.y + y * MM, w.z + uz * s * (hw - 55 * MM) + n[1] * side * 45 * MM); app.handTools.set('driver', at, new V(-ux * s, 0, -uz * s), null, u * 60); app.sfx?.engine?.('fit-driver', u < 0.9 ? 0.12 : 0, 6); }]),
        [0.7, (u) => { app.handTools.set('foam', new V(w.x + ux * (2 * u - 1) * hw + n[0] * side * 60 * MM, w.y + w.h * MM, w.z + uz * (2 * u - 1) * hw + n[1] * side * 60 * MM), out); app.sfx?.play?.('foam', { gap: 0.5, vol: 0.4 }); }]],
      cleanup: () => { W.liveWin = null; W.dirty = true; }, commit: () => app.journal.act('window', {}, app.clock, () => app.objects.add({ ...w, ...(r.bad.includes('foam') ? { nofoam: 1 } : {}) })) });
    }];
  }

  // ---- the facade (crewFacade.js) ----
  _facade(r) { return facadeWork(this, r); }

  // ---- a fence ---------------------------------------------------------------------------------------------------
  _fence(r) {
    const app = this.app, d = app.levels.def, F = app.wallTool.fence, O = app.objects, s = app.settings; if (d?.job && d.job !== 'fence') return null;
    const own = !d.job, f = own ? O.all('fence').find((q) => q.pegs?.some((e) => !e.post && !e.pillar)) || O.all('fence').at(-1) : O.all('fence')[0], fill = own ? (f?.kind && (f.filled || []).length ? f.kind : optOf('fence', r.opt)) : d.q.fill;
    if (own && !f) {
      const c = clearFence(app); if (c) return c; const rec = fencePlan(app, fill), [A, B] = rec.pts, len = rec.pegs.at(-1).s; rec.g = +F._groundOf(rec.pts).toFixed(6); rec.col = F.col;
      return [L('Натягивают шнур', 'Pulling the string'), () => new FitJob(app, { steps: [[1.6, (u) => { app.gardenView.setLiveFence({ ...rec, pts: [A, [A[0] + (B[0] - A[0]) * Math.max(0.05, u), A[1]]], pegs: rec.pegs.filter((q) => q.s <= len * u) }); app.sfx?.play?.('stake', { gap: 0.25, vol: 0.5 }); }]], cleanup: () => app.gardenView.setLiveFence(null), commit: () => app.journal.act('fence-line', {}, app.clock, () => { F.sel = O.add(rec).id; }) })];
    }
    const [A, B] = own ? [] : endsOf(d);
    if (!f) return [L('Натягивают шнур', 'Pulling the string'), () => {
      const pts = [A, B]; let pegs = pegsFor(pts, 2500); if (d.q.drive) { const k = pegs.findIndex((q) => { const x = pegXZ({ pts }, q.s)[0]; return x > (GATE - 1.6) * M && x < GATE * M; }); if (k > 0) pegs = pegs.map((q, i) => (i === k ? { ...q, s: q.s - 1000 } : q)); }
      const rec = { type: 'fence', v: 2, pts, g: +F._groundOf(pts).toFixed(6), step: 2500, H: 1800, kind: d.q.fill, col: F.col, pegs, rails: [], filled: [], gates: [], done: {} };
      new FitJob(app, { steps: [[1.6, (u) => { const E = [A[0] + (B[0] - A[0]) * Math.max(0.05, u), A[1] + (B[1] - A[1]) * u]; app.gardenView.setLiveFence({ ...rec, pts: [A, E], pegs: pegs.filter((q) => q.s <= d.q.len * 1000 * u) }); app.sfx?.play?.('stake', { gap: 0.25, vol: 0.5 }); }]], cleanup: () => app.gardenView.setLiveFence(null), commit: () => app.journal.act('fence-line', {}, app.clock, () => { F.sel = O.add(rec).id; }) });
    }];
    const P = f.pegs, bays = bays2(f), narrow = bays.filter((b) => b.gate < 0 && !b.railed && b.L >= 800 && b.L <= 1500).sort((a, b) => Math.abs(a.L - 1000) - Math.abs(b.L - 1000))[0], hung = (k) => bays.find((b) => b.gate >= 0 && String(f.gates[b.gate].type).startsWith('wicket') === k), wicket = hung(true) || narrow, drive = own || d.q.drive ? hung(false) || bays.find((b) => b.L >= 3000 && b.L <= 4500) : null, ways = [wicket, drive].filter(Boolean), n = P.length;
    let i = P.findIndex((q) => !q.hole && !q.pillar); if (i >= 0) return this.rain('mud') || [L(`Бурят ямы: ${i + 1} из ${n}`, `Boring the holes: ${i + 1} of ${n}`), () => F._drill(f, i), 2.2];
    i = P.findIndex((q) => !q.post && !q.pillar); if (i >= 0) return this.rain('mud') || [L(`Ставят столбы: ${i + 1} из ${n}`, `Setting the posts: ${i + 1} of ${n}`), () => { const k = s.postA, kh = s.postH, by = ways.some((b) => b.a.s === P[i].s || b.b.s === P[i].s); s.postA = r.bad.includes('thin') ? 40 : by && !r.bad.includes('hinge') ? 80 : 60; if (own) s.postH = f.H || 1800; F._post(f, i); s.postA = k; s.postH = kh; }, 1.6];
    i = P.findIndex((q) => q.post && !(q.fill >= 1) && q.hole !== 'anchor'); if (i >= 0) return this.rain('pour') || [L(`Бетонируют столбы: ${i + 1} из ${n}`, `Concreting the posts: ${i + 1} of ${n}`), () => { const key = 'F' + f.id, G = app.concreteGear, [x, z] = pegXZ(f, P[i].s), q = new V(x + 90 * MM, f.g + 60 * MM, z), off = () => { G.pump?.setStream(false); G.set(null); app.sfx?.engine?.('pump', 0); app.gardenView.setAnim(key, null); }; new FitJob(app, { steps: [[1.1, (u) => { app.gardenView.setAnim(key, { pour: { i, f: u } }); G.set('hose', q, 0); app.sfx?.engine?.('pump', 0.4); if (G.pump?.ready) G.pump.setStream(u < 0.95, () => q.y - 200 * MM * (1 - u), app.clock, 1 / 40, true); }]], onAbort: off, commit: () => { off(); app.journal.act('fence-conc', {}, app.clock, () => O.update(f.id, { pegs: O.get(f.id).pegs.map((e, k) => (k === i ? { ...e, fill: 1, pourT: +app.clock.toFixed(3) } : e)) })); } }); }];
    const need = bays.filter((b) => !ways.includes(b) && !b.railed); if (need.length) {
      // (a pipe over two bays where the next one is a plain bay too)
      const b = need[0], nx = need[1], b1 = nx && Math.abs(nx.a.s - b.b.s) < 1 && nx.b.s - b.a.s <= 6000 ? nx : b, y = railRows(own ? b.a.post?.h || f.H || 1800 : 1800).find((v) => !(f.rails || []).some((o) => Math.abs(o.y - v) < 5 && o.a < b.b.s - 1 && o.b > b.a.s + 1)); if (y != null) return this.rain('weld') || [L('Варят прожилины', 'Welding the rails'), () => { if (own && !(f.rails || []).length) this.wait(3, L('Прошло три дня: бетон у столбов схватился', 'Three days later: the concrete round the posts has set')); F._weld(f, { a: b.a.s, b: b1.b.s, y, sec: 'r4020', side: own ? -1 : 1 }); }, 3];   // (the infill to the street, the posts inside)
    }
    if (bays.some((b) => b.railed && !b.filled && b.gate < 0)) return [L('Крепят заполнение', 'Fixing the infill'), () => { const k = [s.fenceKind, s.fenceCol]; s.fenceKind = fill; if (own) s.fenceCol = f.col; F._fill(f); if (own) [s.fenceKind, s.fenceCol] = k; }, 1.3];
    for (const [b, t] of [[wicket, 'wicket'], [drive, own ? gateOf(app) : 'swing']]) if (b && b.gate < 0) return [t === 'wicket' ? L('Вешают калитку', 'Hanging the wicket') : L('Вешают ворота', 'Hanging the gate'), () => { const w = s.gateSwing, hg = s.gateHinge; if (own && !(f.gates || []).length) this.wait(4, L('Прошла неделя: столбы держат ворота', 'A week since the pour: the posts will carry the gate')); if (own) s.gateSwing = 'back'; if (t === 'slide') s.gateHinge = wicket && wicket.mid < b.mid ? 'R' : 'L'; s.gateType = t; F._gate(f, b.mid); s.gateSwing = w; s.gateHinge = hg; }]   // (a sliding leaf goes away from the wicket);
    return null;
  }

  // ---- the plot: a pool, the garden (crewYard.js) ----
  _pool(r) { return YARD_STEPS.pool(this.app, this, r); }
  _garden(r) { return YARD_STEPS.garden(this.app, this, r); }

  // ---- a blind area --------------------------------------------------------------------------------------------
  _blindArea(r, d) {
    const app = this.app, O = app.objects, B = app.wallTool.blind, t = app.terrain, b = O.all('blind').at(-1);
    if (!b) return [L('Опалубка по контуру', 'Edge boards'), () => { const H = B._house(new V(0, 0, 0)); if (!H) return; const nb = newBlind(H, 1000), g = B._ground(H, { ...nb, g: H.g }), rec = { type: 'blind', ...nb, g: +g.toFixed(6), form: true, based: true }, P = planOf(rec), pts = P.segs.map((q) => { const m = (q.s0 + q.s1) / 2, [x, z] = q.axis === 'a' ? P.W2(m, q.at) : P.W2(q.at, m); return new V(x, g + 150 * MM, z); }); new FitJob(app, { steps: pts.map((q) => [0.5, (u) => { app.handTools.set('hammer', q, UP, null, Math.abs(Math.sin(u * 9)) * 0.6); app.sfx?.play?.('hammer_nail', { gap: 0.18, at: q }); }]), commit: () => app.journal.act('blind-form', {}, app.clock, () => { B.sel = O.add(rec).id; }) }); }];
    if (b.stripped) return null; const P = planOf(b), list = cellList(P), keys = [...list.keys], c0 = b.rects[0], mid = [(c0[0] + c0[2]) / 2, (c0[1] + c0[3]) / 2], ang = new Map(keys.map((k) => { const c = P.cells.get(k); return [k, round1(c.a - mid[0], c.d - mid[1], (c0[2] - c0[0]) / 2, (c0[3] - c0[1]) / 2)]; })); keys.sort((x, y) => ang.get(x) - ang.get(y));
    const where = (u) => { const c = P.cells.get(keys[Math.min(keys.length - 1, Math.floor(u * keys.length))]), [x, z] = P.W2(c.a, c.d); return new V(x, t.heightAt(x, z), z); };
    // (a layer going round the house: the record grown a sixteenth at a time)
    const round = (say, field, dur, snd, more = {}) => [say, () => { app.journal.begin('blind-' + field, {}, app.clock); let k = 0; new FitJob(app, { steps: [[dur, (u) => { const i = Math.ceil(u * 16); if (i > k) { k = i; O.update(b.id, { [field]: runsOf(new Set(keys.slice(0, Math.ceil(keys.length * i / 16)))), ...more }); app.wallView.blindDirty = true; app.sfx?.play?.(snd, { at: where(u), vol: 0.6 }); } }]], onAbort: () => app.journal.cancel(), commit: () => app.journal.commit(app.clock) }); }];
    if (leftOf(b, 'geo') > 0.05) return round(L('Раскатывают геотекстиль', 'Rolling out the geotextile'), 'geo', 3, 'fabric');
    for (const [l, m, want, say] of [['sand', M_SAND, 60, L('Песок 6 см', 'Sand, 6 cm')], ['grav', M_G5, 120, L('Щебень 6 см', 'Gravel, 6 cm')]]) if (leftOf(b, l) > 0.08) return [say, () => {
      const cells = []; for (let i = 0; i < t.nat.length; i++) { const x = t.toWorldX(i % t.nx), z = t.toWorldZ(Math.floor(i / t.nx)), [a, q] = P.frame(x, z), k = P.cellAt(a, q); if (P.cells.has(k) && !(t.conc[i] > 0)) cells.push([i, ang.get(k)]); } app.journal.begin('blind-' + l, {}, app.clock);
      new FitJob(app, { steps: [[4, (u) => { for (const [i, a] of cells) { const h = Math.max(0, Math.min(1, (u * 1.1 - a) / 0.1)) * want * MM; if (u >= 1 || h > t.loose[i]) { const w = u >= 1 ? want * MM : h; if (w > t.loose[i]) t._push(i, w - t.loose[i], m); } } t.markAll(); t.version++; app.sfx?.pour?.(0.35, l === 'sand' ? 'sand_pour' : 'gravel_pour'); }]], onAbort: () => app.journal.cancel(), commit: () => app.journal.commit(app.clock) });
    }];
    if (leftOf(b, 'mesh') > 0.1 && !r.bad.includes('mesh')) return round(L('Кладут сетку', 'Laying the mesh'), 'mesh', 3, 'wire');
    if (!(b.fill >= 0.95)) return this.rain('pour') || [L('Льют бетон, правило, уклон', 'Pouring and screeding to a fall'), () => {
      const n = list.n, order = [...list.keys].map((k) => ang.get(k)), G = app.concreteGear, off = () => { G.pump?.setStream(false); G.set(null); app.sfx?.engine?.('pump', 0); }, bad = r.bad.includes('level'); app.journal.begin('blind-pour', {}, app.clock); let k = 0;
      new FitJob(app, { steps: [[9, (u) => { const i = Math.ceil(u * 24), q = where(u); if (u < 1) { G.set('hose', q, 0); app.sfx?.engine?.('pump', 0.4); if (G.pump?.ready) G.pump.setStream(true, () => q.y, app.clock, 1 / 40); } if (i <= k) return; k = i; const lv = order.map((a) => Math.round(80 * Math.max(0, Math.min(1, (i / 24 * 1.08 - a) / 0.08)))), full = new Set(list.keys.filter((_, j) => lv[j] >= 72)); O.update(b.id, { lv, sm: lv.map((v) => (v >= 80 ? (bad ? 0.3 : 0.7) : 0.3)), fill: +(lv.reduce((s, v) => s + v, 0) / n / 80).toFixed(4), fin: runsOf(full), finKind: 'conc', castT: b.castT ?? +app.clock.toFixed(2), wetT: +app.clock.toFixed(2), ...(i >= 24 ? { pourT: +app.clock.toFixed(2) } : {}) }); app.wallView.blindDirty = true; }], [0.2, () => off()]], onAbort: () => { off(); app.journal.cancel(); }, commit: () => { off(); app.journal.commit(app.clock); } });
    }];
    return [L('Снимают доски', 'Taking the boards off'), () => { this.days(); B.sel = b.id; B._strip(b); }];
  }

  // ---- a machine for hire (the career: a shift of it paid when it is taken; the free building has its own) ----
  // → true: not yet — asked first; go: what to do once it is paid
  rent(kind, go) {
    const app = this.app, l = app.levels; if (!l?.on || app.filmMode) return false; const k = RENTS[kind] ? kind : 'loader';
    if (app.objects.all('rent').some((r) => (r.kind === k || (r.kind === 'haul' && k !== 'excavator')) && r.until > app.clock)) return false;
    l.rentSheet(k, RENTS[k], () => { if (app.budget.money < RENTS[k].usd) { app.ui.toast(L('На аренду не хватает денег', 'Not enough money to rent it')); return; } app.objects.add({ type: 'wage', usd: -RENTS[k].usd, rent: k }); app.objects.add({ type: 'rent', kind: k, until: app.clock + SHIFT }); app.sfx?.cash?.(); app.budget.refresh(); app.scheduleSave?.(); go(); }); return true;
  }
}
const hipOf = (r) => r.wings.some((w) => { const f = wingShape(r, w); return !f.mono && f.ends.includes('hip'); }), stepsOf = (r) => (hipOf(r) ? ['plate', 'joists', 'ridge', 'hips', 'frame', 'memb', 'battens', 'cover', 'trim'] : STEPS);
const XA = new V(1, 0, 0), lerp3 = (a, b, u) => a + (b - a) * u, ease2 = (u) => 1 - (1 - u) * (1 - u);
// how far round a rectangle (half sides hx, hy) a point beside it is: 0…1, evenly by its length
function round1(x, y, hx, hy) { const P = 4 * (hx + hy), kx = x / hx, ky = y / hy, c = (v, h) => Math.max(-h, Math.min(h, v)); if (Math.abs(ky) >= Math.abs(kx)) return (ky < 0 ? c(x, hx) + hx : 2 * hx + 2 * hy + (hx - c(x, hx))) / P; return (kx > 0 ? 2 * hx + c(y, hy) + hy : 4 * hx + 2 * hy + (hy - c(y, hy))) / P; }
// (a flat roof's layers: the record's key, the words, the strip's width, its lap, a board's length (0: a roll), the sound)
const FLAT = [['vap', 'Пароизоляция', 'The vapour barrier', ROOF.vapW, ROOF.vapLap, 0, 'fabric'], ['xps', 'Утеплитель 150 мм', 'Insulation, 150 mm', ROOF.xpsW, 0, ROOF.xpsL, 'plank'], ['wedge', 'Клинья, уклон 2 %', 'Tapered boards, a 2 % fall', ROOF.wedgeL, 0, ROOF.wedgeL, 'plank'], ['memS', 'Мембрана и отливы парапета', 'The membrane and the copings', ROOF.memW, ROOF.memLap, 0, 'fabric']];
const STEPS = ['plate', 'joists', 'ridge', 'frame', 'memb', 'battens', 'cover', 'trim'];
// (the crews' pictures: photographs where there are, else a drawing — the owner puts his own under the same names)
export const pic = (kind, tier) => `assets/crews/${CREWS[kind].pic}-${tier ? 'pro' : 'low'}.jpg`;
