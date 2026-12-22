import * as THREE from 'three';
import { MODEL_SCALE, M_SAND, M_G5, M_G20 } from '../config.js';
import { LANG } from '../i18n/i18n.js';
import { FitJob, ease } from '../tools/fitJob.js';
import { crewDig } from './crewDig.js';
import { digPit, bedPit } from '../tools/pitJob.js';
import { findBelt, beltCage, boardsOf, BeltChannel, toWorld } from '../tools/belt.js';
import { findHouse } from '../tools/pitchedTool.js';
import { wingShape, planes, frameOf, MEMB } from '../world/pitched.js';
import { pegsFor, bays2, pegXZ, railRows } from '../world/fence2.js';
import { aacTint, homeOf, glueOf } from '../world/aacLook.js';
import { newBlind, planOf, cellList, runsOf, leftOf } from '../world/blind.js';
import { housePieces, courses } from './clientHouse.js';
import { PALLETS } from './budget.js';
import { projectOf } from './projects.js';
import { siteOf, endsOf } from './jobs.js';
import { GATE } from '../world/street.js';

// The crews for hire (the owner, 2026-12-22: «игра из симуляции строителя превращается в симуляцию менеджера: инвестировал деньги,
// а получил больше»; two levels of them; «работа идёт на глазах»): the concrete men (the foundation from the dig to the boards off), the
// masons (to the ring beam), the roofers, the window fitters, the fencers. A crew does what is missing — read off the plot every time, so it
// goes on after a reload, after an undo, after the player's own hands: the next piece of work is one action (a journal entry, its materials
// paid in it), played out piece by piece by the game's own tools. Its wage — agreed and paid beforehand, a record apart from the journal
// (wage). A cheap crew forgets things (bad): what it forgot the checks find, and the buyer after them.
const L = (ru, en) => (LANG === 'en' ? en : ru), S = MODEL_SCALE, M = 1 / S, MM = M / 1000, V = THREE.Vector3, UP = new V(0, 1, 0);
export const CREWS = {
  concrete: { name: ['Бетонщики', 'Concrete crew'], job: ['Фундамент под ключ: земля, подушка, доски, арматура, бетон', 'The whole foundation: the dig, the bed, the boards, the rebar, the concrete'], rate: [26, 45], bad: ['compact', 'rebar'], pic: 'concrete' },
  mason: { name: ['Каменщики', 'Masons'], job: ['Стены по проекту: гидроизоляция, кладка, перемычки, армопояс', 'The walls by the project: the damp course, the blocks, the lintels, the ring beam'], rate: [42, 72], bad: ['dpc', 'bond', 'lintel', 'belt'], pic: 'mason' },
  roof: { name: ['Кровельщики', 'Roofers'], job: ['Крыша целиком: от мауэрлата до конька', 'The whole roof: from the wall plate to the ridge'], rate: [15, 27], bad: ['memb'], pic: 'roof' },
  window: { name: ['Оконщики', 'Window fitters'], job: ['Окна и дверь по проекту', 'The windows and the door by the project'], rate: [0, 90], bad: [], pic: 'window' },
  fence: { name: ['Заборщики', 'Fencers'], job: ['Забор под ключ: столбы, бетон, заполнение, калитка', 'The whole fence: the posts, the concrete, the infill, the wicket'], rate: [22, 38], bad: ['thin', 'hinge'], pic: 'fence' },
};
const RISK = 0.5;   // (a cheap crew: how often it makes a mistake)
export const RENTS = { loader: { name: ['Погрузчик', 'Loader'], usd: 140 }, truck: { name: ['Самосвал', 'Dump truck'], usd: 90 }, excavator: { name: ['Экскаватор', 'Excavator'], usd: 190 }, haul: { name: ['Погрузчик с самосвалом', 'Loader with a dump truck'], usd: 210 } };
const SHIFT = 600;   // s of the game: a shift of a hired machine

export class Crews {
  constructor(app) { this.app = app; this.fast = false; this.t = 0; this.touchT = -1e9; window.addEventListener('pointerdown', () => { this.touchT = performance.now(); }, { passive: true, capture: true }); }
  get rec() { return this.app.objects.all('crew')[0] || null; }
  // the drawing they work by: the project chosen; a client's garage
  spec() { const l = this.app.levels, d = l?.def; if (d?.job === 'garage') { const s = siteOf(d); return { ...s, ops: s.ops.map((o) => ({ ...o, key: 'gar1' })), roof: { style: 'gable' } }; } return d?.job ? null : projectOf(this.app); }
  outline(p) { const O = this.app.objects.all('outline').filter((o) => o.kind === 'rect'); return O.find((o) => p.cx * M > o.x0 && p.cx * M < o.x1 && p.cz * M > o.z0 && p.cz * M < o.z1) || null; }

  // (on a client's job the pay to come is counted in: the crew and the materials may go on it)
  get credit() { return this.app.levels?.def?.job ? this.app.levels.def.pay : 0; }

  // ---- what there is to do: { left (0…1), size (m², m³, …), unit, usd: [cheap, good], why (it can not begin) } ----
  quote(kind) {
    const C = CREWS[kind], w = this.work(kind); if (!w) return null;
    const usd = C.rate.map((r) => Math.max(r ? 60 : 0, Math.round(r * w.size * w.left / 10) * 10)); return { ...w, usd };
  }
  work(kind) {
    const app = this.app, d = app.levels?.def, p = this.spec();
    if (kind === 'fence') { if (d?.job !== 'fence') return null; const st = app.levels.st, k = st ? ['posts', 'conc', 'fill', 'wicket'].reduce((s, q) => s + (st[q]?.k || 0), 0) / 4 : 0; return { left: k > 0.99 ? 0 : 1 - k, size: d.q.len, unit: ['м', 'm'] }; }
    if (kind === 'concrete' && d?.job === 'blind') { const st = app.levels.st, k = st ? ['form', 'bed', 'top', 'strip'].reduce((s, q) => s + (st[q]?.k || 0), 0) / 4 : 0; return { left: 1 - k, size: (d.q.size[0] + d.q.size[1]) * 2 * 0.62, unit: ['м²', 'm²'] }; }
    if (!p) return d && !d.job && kind !== 'fence' ? { left: 1, size: d.size[0] * d.size[1], unit: ['м²', 'm²'], why: 'project' } : null;
    if (kind === 'concrete') { if (d.job) return null; const G = this.soil(p); return { left: G.conc > 0.93 && !this.forms(p).length ? 0 : 1 - 0.35 * G.dug - 0.25 * G.bed - 0.35 * G.conc, size: p.a * p.b, unit: ['м²', 'm²'] }; }
    if (kind === 'mason') {
      if (d.job) return { left: this.belt(p)?.stripped ? 0 : 1, size: 2 * (p.a + p.b) * 0.16, unit: ['м³', 'm³'] };
      const P = this.pieces(p), miss = P ? this.missing(P.units).length / P.units.length : 1, b = this.belt(p); return { left: miss * 0.85 + (b?.stripped ? 0 : 0.15), size: courses(p).reduce((s, q) => s + (q.b - q.a) / 1000 * 0.075, 0), unit: ['м³', 'm³'], ...(P ? {} : { why: 'slab' }) };
    }
    if (kind === 'roof') { const r = this.roofRec(p), sq = r ? stepsOf(r) : STEPS, n = r ? sq.filter((k) => r.done?.[k] === true).length : 0, up = app.objects.all('unit').length > 40 && !!findHouse(app, new V(p.cx * M, 0, p.cz * M), true); return { left: 1 - n / sq.length, size: (p.a + 1) * (p.b + 1), unit: ['м²', 'm²'], ...(up && (d.job || app.levels.st?.walls?.ok) ? {} : { why: 'walls' }) }; }
    if (kind === 'window') { const w = p.ops.filter((o) => o.key), have = this.missingWins(p); return { left: have.length / Math.max(1, w.length), size: w.length, unit: ['шт', 'pcs'], ...(this.pieces(p) && app.levels.st?.[d.job ? 'gate' : 'walls'] && (d.job || app.levels.st.walls.ok) ? {} : { why: 'walls' }) }; }
    return null;
  }
  hire(kind, tier) {
    const app = this.app, q = this.quote(kind); if (!q || q.why || !(q.left > 0.001) || this.rec) return false;
    const usd = q.usd[tier]; if (app.budget.money + this.credit < usd) { app.ui.toast(L('На бригаду не хватает денег', 'Not enough money for the crew')); return false; }
    if (app.journal.pending) app.journal.commit(app.clock);
    const C = CREWS[kind], rules = app.levels.def.rules, list = C.bad.filter((b) => !rules || !app.levels.def.job || rules.includes(b) || (b === 'compact' && 0)), bad = [];
    if (tier === 0 && list.length && Math.random() < RISK) bad.push(list[Math.floor(Math.random() * list.length)]);
    if (usd) app.objects.add({ type: 'wage', usd: -usd, crew: kind });
    app.objects.add({ type: 'crew', kind, tier, bad, usd, t: app.clock });
    app.sfx?.cash?.(); app.budget.refresh(); app.scheduleSave?.(); this.look(kind); this.bar(); this.touchT = -1e9;
    return true;
  }
  // (the camera to where they work — once; the finger may turn it any way after)
  look(kind) {
    const app = this.app, p = this.spec(), d = app.levels.def, g = app.rig.goal; if (!p) { if (d.job === 'fence') return; g.target.set(0, 0.1, 0); g.dist = 20 * M; g.pitch = 0.5; return; }
    g.target.set(p.cx * M, (kind === 'concrete' ? 0 : kind === 'roof' ? 2.6 : 1.2) * M + 0.02, p.cz * M); g.dist = (kind === 'concrete' ? 20 : 23) * M * Math.max(1, p.a / 9); g.pitch = kind === 'roof' ? 0.62 : 0.5; app.poke?.();
  }
  dismiss() { const r = this.rec; if (r) this.app.objects.remove(r.id); this.fast = false; this.bar(); this.app.scheduleSave?.(); this.app.levels.refresh(true); }

  // ---- every frame: the next piece of work when the last is done and the hand is free ----
  update(dt) {
    const app = this.app, r = this.rec; if (!r) { if (this.el && !this.el.hidden) this.bar(); return; }
    if (app.physJob) { if (app.physJob.crew) app.physJob.rate = (app.physJob.crew || 1) * (this.fast ? 3 : 1); return; }
    this.t += dt; if (this.t < 0.12 || app.journal.pending || app.physLoading || app.wallTool.dpc?.busy || app.wallTool.busy) return; this.t = 0;
    if (Object.values(app.concreteTools).some((t) => t.busy) || app.machineTool.busy() || app.shovelTool.busy) return;
    let f = null; try { f = this[`_${r.kind}`](r); } catch (e) { console.warn('crew', r.kind, e); f = null; this.err = String(e); }
    if (!f) { const C = CREWS[r.kind]; this.dismiss(); app.ui.toast(L(`${C.name[0]} закончили. Проверьте работу`, `${C.name[1]}: done. Look the work over`)); app.sfx?.play?.('till'); return; }
    if (app.budget.on && app.budget.money + this.credit < 0) { this.say(L('Стоят: нет денег на материалы', 'Standing idle: no money for materials')); this.t = -1; return; }
    this.say(f[0]); f[1](); if (app.physJob) app.physJob.crew = f[2] || 1;
    app.poke?.();
  }
  say(s) { if (this.now === s && this.el && !this.el.hidden) return; this.now = s; this.bar(); }
  bar() {
    const r = this.rec; if (!this.el) { this.el = document.createElement('div'); this.el.id = 'crew-bar'; this.el.className = 'crew-bar'; this.el.dataset.notr = ''; document.getElementById('ui')?.append(this.el); }
    this.el.hidden = !r; document.getElementById('ui')?.classList.toggle('crewed', !!r); if (!r) return; if (this.app.shovel) this.app.shovel.root.visible = false; const C = CREWS[r.kind];
    this.el.innerHTML = `<img src="${pic(r.kind, r.tier)}" alt=""><span><b>${L(...C.name)}</b><small>${this.now || ''}</small></span><button data-c="fast" class="${this.fast ? 'on' : ''}" aria-label="${L('Быстрее', 'Faster')}">×3</button>`;
    this.el.querySelector('[data-c=fast]').onclick = () => { this.fast = !this.fast; this.bar(); };
  }

  // ---- the foundation -----------------------------------------------------------------------------------------
  soil(p) {
    const t = this.app.terrain, o = this.outline(p), out = { n: 0, dug: 0, bed: 0, sand: 0, comp: 0, conc: 0 }; if (!o) return out; const K = t.lH.length / t.nat.length;
    for (let z = o.z0 + 0.15 * M; z < o.z1 - 0.1 * M; z += 0.2 * M) for (let x = o.x0 + 0.15 * M; x < o.x1 - 0.1 * M; x += 0.2 * M) {
      const i = t.index(x, z); out.n++; if (t.orig[i] - t.nat[i] > 300 * MM) out.dug++; let s = 0, g = 0; for (let k = 0; k < t.lN[i]; k++) { const m = t.lM[i * K + k], h = t.lH[i * K + k]; if (m === M_SAND) s += h; if (m === M_G5 || m === M_G20) g += h; }
      if (s > 110 * MM) out.sand++; if (s + g > 210 * MM) out.bed++; if (t.comp[i] > 0.8) out.comp++; if (t.conc[i] > 180 * MM) out.conc++;
    }
    for (const k of ['dug', 'sand', 'bed', 'comp', 'conc']) out[k] /= Math.max(1, out.n); return out;
  }
  forms(p) { const o = this.outline(p); return o ? this.app.objects.all('form').filter((f) => f.outlineId === o.id) : []; }
  _concrete(r) {
    const app = this.app, d = app.levels.def; if (d.job === 'blind') return this._blindArea(r, d);
    const p = this.spec(), o = p && this.outline(p); if (!o) return null; const G = this.soil(p), F = this.forms(p), cage = app.objects.all('cage').some((c) => c.outlineId === o.id);
    if (G.conc < 0.93) {
      if (G.dug < 0.97 && G.bed < 0.5) {
        // (the excavator and the truck come first; no machine could be read — by hand)
        const mt = app.machineTool; if (!(mt.exc?.loaded && mt.truck?.loaded) && !this.noMachines) { if (!this._come) { this._come = 1; Promise.all([mt.ensureExc(), mt.ensureTruck()]).catch(() => { this.noMachines = true; }); this._comeT = performance.now(); } if (performance.now() - this._comeT > 25000) this.noMachines = true; return [L('Едет экскаватор', 'The excavator is on its way'), () => {}]; }
        return [L('Копают котлован', 'Digging the pit'), () => { if (this.noMachines || G.dug > 0.4 || !crewDig(app, o)) digPit(app, o); }];
      }
      if (G.sand < 0.95 && G.bed < 0.95) return [L('Песчаная подушка 15 см', 'A sand bed, 15 cm'), () => bedPit(app, o, 150, 'sand', null, { ram: !r.bad.includes('compact') })];
      if (G.bed < 0.95) return [L('Щебень 10 см', 'Gravel, 10 cm'), () => bedPit(app, o, 250, 'g20', null, { from: 150, ram: !r.bad.includes('compact') })];
      if (!F.length) return [L('Ставят опалубку', 'Setting the boards'), () => { const k = app.settings.slab; app.settings.slab = 250; app.formTool.formAround(o); app.settings.slab = k; }];
      if (!cage && !r.bad.includes('rebar')) return [L('Вяжут каркас', 'Tying the rebar'), () => app.rebarTool.cageIn(o), 0.6];
      return [L('Льют бетон', 'Pouring the concrete'), () => this.pour(o)];
    }
    if (F.length) return [L('Снимают опалубку', 'Taking the boards off'), () => { if (app.formTool.softFor(F) > 0) this.days(); app.formTool.strip(new V((o.x0 + o.x1) / 2, 0, (o.z0 + o.z1) / 2), {}); }];
    return null;
  }
  days() { const app = this.app; app.clock += 220; app.terrain.clock = app.clock; app.ui.toast(L('Прошло три дня: бетон окреп', 'Three days later: the concrete is strong')); }
  // the slab: the hose going to and fro ahead of a sloping front, the concrete level behind it (12 m³ in 14 s)
  pour(o) {
    const app = this.app, t = app.terrain, G = app.concreteGear, long = o.x1 - o.x0 >= o.z1 - o.z0, A0 = long ? o.x0 : o.z0, A1 = long ? o.x1 : o.z1, C0 = long ? o.z0 : o.x0, C1 = long ? o.z1 : o.x1, T = 250 * MM, slope = 1.3 * M, len = A1 - A0 + slope, cells = [];
    const ix0 = Math.max(0, Math.floor(t.toCellX(o.x0))), ix1 = Math.min(t.rx, Math.ceil(t.toCellX(o.x1))), iz0 = Math.max(0, Math.floor(t.toCellZ(o.z0))), iz1 = Math.min(t.rz, Math.ceil(t.toCellZ(o.z1)));
    for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) { const x = t.toWorldX(ix), z = t.toWorldZ(iz); if (x >= o.x0 && x <= o.x1 && z >= o.z0 && z <= o.z1) cells.push([iz * t.nx + ix, long ? x : z, long ? z : x]); }
    const base = cells.map(([i]) => t.nat[i] + t.loose[i]).sort((a, b) => a - b)[cells.length >> 1], top = base + T, off = () => { G.pump?.setStream(false); G.set(null); app.sfx?.engine?.('pump', 0); app.sfx?.engine?.('vibro', 0); };
    app.journal.begin('crew-pour', { id: o.id }, app.clock); let ph = 0, last = 0; const wide = C1 - C0, at = (a, b, y) => new V(long ? a : b, y, long ? b : a), bump = (a, b) => (Math.sin(a * 63 + b * 29) + Math.sin(b * 87 - a * 41)) * 6 * MM;
    const lay = (i, a, b, k, flat) => { const want = Math.max(0, (top - t.nat[i] - t.loose[i]) * (k >= 1 ? 1 : k * (2 - k)) + (k > 0.2 ? bump(a, b) * (1 - flat) : 0)); if (t.conc[i] <= 1e-6) { t.cBase[i] = 0; t.cY[i] = 0; t.cTime[i] = app.clock; } t.conc[i] = want; };
    const T1 = Math.max(9, (A1 - A0) * wide / M / M * 0.27), rows = Math.max(2, Math.ceil(wide / (1.9 * M)));
    new FitJob(app, {
      steps: [[0.1, () => { app.sfx?.engine?.('pump', 0.5); }], [T1, (u) => {
        // (the hose across and back at ≤ 3,5 m/s, the front's edge in tongues)
        const f = A0 + len * u; ph += Math.max(0, u - last) * T1 * Math.min(2.2, 3.3 * M / (wide * 0.42)); last = u; const c = (C0 + C1) / 2 + Math.sin(ph) * wide * 0.42;
        for (const [i, a, b] of cells) { const wob = (Math.sin(b * 23) * 0.6 + Math.sin(b * 51 + 2) * 0.4) * 0.14 * M, k = Math.max(0, Math.min(1, (f + (u < 1 ? wob : 0) - a) / slope)); if (k <= 0 || (k >= 1 && t.cY[i] === Math.fround(0.001))) continue; lay(i, a, b, k, 0); if (k >= 1) t.cY[i] = 0.001; t.cSm[i] = 0.3; }
        t._touch(ix0, iz0, ix1, iz1);
        const a = Math.max(A0 + 0.2 * M, Math.min(A1 - 0.2 * M, f - slope * 0.35)), q = at(a, c, 0); q.y = t.heightAt(q.x, q.z);
        if (u < 1) { G.set('hose', q, 0); if (G.pump?.ready) G.pump.setStream(true, (x, z) => (t.inside(x, z) ? t.heightAt(x, z) : q.y), app.clock, 1 / 40); }
      }], [0.2, () => off()],
      // (the poker, put in every half a metre; then the rule from end to end: flat to 3 mm)
      [3.4, (u) => { const f = u * 9.999, r2 = Math.floor(f), d = (r2 % 2 ? 1 - (f - r2) : f - r2), a = A0 + (A1 - A0) * (r2 + 0.5) / 10, dip = Math.abs(Math.sin(f * wide / (0.5 * M) * Math.PI)); G.set('vibro', at(a, C0 + wide * (0.06 + 0.88 * d), top - 60 * MM * dip), 0); app.sfx?.engine?.('vibro', 0.35); }],
      [Math.max(2.6, rows * 1.1), (u) => { const f = u * rows * 0.9999, w = Math.floor(f), g = f - w, a = A0 + (A1 - A0) * g; app.sfx?.engine?.('vibro', 0); G.set('screed', at(a, C0 + wide * (w + 0.5) / rows, top), long ? Math.PI / 2 : 0); for (const [i, p, b] of cells) { const l = Math.floor((b - C0) / wide * rows); if (l < w || (l === w && p <= a) || u >= 1) { if (t.cSm[i] < 0.7) { lay(i, p, b, 1, 1); t.cSm[i] = 0.75; } } } t._touch(ix0, iz0, ix1, iz1); app.sfx?.play?.('rake', { vol: 0.25, gap: 0.5 }); }], [0.1, () => off()]],
      onAbort: () => { off(); app.journal.cancel(); }, commit: () => { off(); for (const [i, a, b] of cells) { lay(i, a, b, 1, 1); t.cSm[i] = 1; t.cY[i] = 0; } t.cActive = null; app.journal.commit(app.clock); },
    });
  }

  // ---- the walls -----------------------------------------------------------------------------------------------
  pieces(p, bad = this.rec?.kind === 'mason' ? this.rec.bad : []) {
    const app = this.app, t = app.terrain, x = p.cx * M, z = p.cz * M; if (!t.inside(x, z) || !(t.conc[t.index(x, z)] > 100 * MM)) return null;
    const top = t.heightAt(x, z), key = [p.key || 'g', p.a, p.b, top.toFixed(5), bad.join()].join('|'); if (this._pk === key) return this._pp;
    const first = p.ops.findIndex((o) => o.sill > 0); this._pk = key; return (this._pp = housePieces({ ...p, stack: bad.includes('bond'), ops: p.ops.map((o, i) => (bad.includes('lintel') && i === first ? { ...o, noLintel: true } : o)) }, top));
  }
  // (a place is taken where there is masonry already: the player's own blocks are built on, not through)
  missing(list) {
    const cell = 0.7 * M, map = new Map(), key = (x, y, z) => `${Math.floor(x / cell)},${Math.round(y / (253 * MM))},${Math.floor(z / cell)}`;
    for (const u of this.app.objects.all('unit')) if (u.p && u.s) { const k = key(...u.p); (map.get(k) || map.set(k, []).get(k)).push(u); }
    const over = (u) => { for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) for (const v of map.get(`${Math.floor(u.p[0] / cell) + i},${Math.round(u.p[1] / (253 * MM)) + j},${Math.floor(u.p[2] / cell) + k}`) || []) { const Xu = Math.abs(u.q[1]) < 0.1 || Math.abs(u.q[1]) > 0.99, Xv = Math.abs(v.q[1]) < 0.1 || Math.abs(v.q[1]) > 0.99, w = (o, X, i2) => (i2 ? (X ? o.s[2] : o.s[0]) : (X ? o.s[0] : o.s[2])) / 2; if (Math.abs(u.p[1] - v.p[1]) < 130 * MM && Math.abs(u.p[0] - v.p[0]) < w(u, Xu, 0) + w(v, Xv, 0) - 30 * MM && Math.abs(u.p[2] - v.p[2]) < w(u, Xu, 1) + w(v, Xv, 1) - 30 * MM) return true; } return false; };
    return list.filter((u) => !over(u));
  }
  belt(p) { return this.app.objects.all('belt').find((b) => { const [x, z] = toWorld(b, b.ni * b.c / 2, b.nj * b.c / 2); return b.kind !== 'pool' && Math.hypot(x - p.cx * M, z - p.cz * M) < 2 * M; }) || null; }
  _mason(r) {
    const app = this.app, p = this.spec(), O = app.objects, job = !!app.levels.def.job; if (!p) return null;
    if (!job) {
      const P = this.pieces(p); if (!P) return null; const none = this.missing(P.units);
      if (!r.bad.includes('dpc') && none.length === P.units.length) { const q = P.dpc.find((d) => !O.all('dpc').some((e) => Math.hypot((e.a[0] + e.b[0] - d.a[0] - d.b[0]) / 2, (e.a[1] + e.b[1] - d.a[1] - d.b[1]) / 2) < 0.3 * M)); if (q) return [L('Гидроизоляция под стены', 'The damp course'), () => { app.settings.dpcW = 400; app.wallTool.dpc.line(new V(q.a[0], q.y, q.a[1]), new V(q.b[0], q.y, q.b[1])); }]; }
      if (none.length) {
        const row = Math.min(...none.map((u) => u.row)), us = none.filter((u) => u.row === row), ls = this.missing(P.lintels.filter((u) => u.row === row)); if (!this.stock(us.length)) return [L('Ждут блоки: нет денег', 'Waiting for blocks: no money'), () => {}];
        return [L(`Кладут ряд ${row + 1} из ${p.courses}`, `Laying course ${row + 1} of ${p.courses}`), () => this.course(us, ls)];
      }
    }
    const wt = Math.max(...O.all('unit').map((u) => (u.p ? u.p[1] + u.s[1] / 2 : 0))), b = this.belt(p), cz = p.cz * M + (p.b / 2 - 0.15) * M;
    if (!b) { const f = findBelt(app, new V((p.cx - p.a / 4) * M, wt, cz), null, null), rec = f?.rec || f?.belt || f; if (!rec?.mask) return null; return [L('Опалубка армопояса', 'Boards for the ring beam'), () => this.beltForm(rec)]; }
    if (b.stripped) return null; const caged = O.all('cage').some((c) => c.beltId === b.id);
    if (!(b.fill >= 0.95)) { if (!caged && !r.bad.includes('belt')) return [L('Каркас армопояса', 'The ring beam\'s cage'), () => this.taps(b, 'hook', 1.8, () => app.journal.act('belt-cage', {}, app.clock, () => O.add({ type: 'cage', beltId: b.id, ...beltCage(b) })), 'wire')]; return [L('Льют армопояс', 'Casting the ring beam'), () => this.beltPour(b)]; }
    return [L('Снимают доски пояса', 'Taking the ring beam\'s boards off'), () => { this.days(); this.taps(b, 'hammer', 1.2, () => app.journal.act('belt-strip', {}, app.clock, () => O.update(b.id, { stripped: true, set: true })), 'plank'); }];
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
    const app = this.app, W = app.wallView, H = app.handTools.tools.mallet, T = 0.6, side = (u) => (Math.abs(u.q[1]) > 0.3 ? 2 : 0) + ((Math.abs(u.q[1]) > 0.3 ? u.p[0] - this.spec().cx * M : u.p[2] - this.spec().cz * M) > 0 ? 1 : 0);
    const groups = [0, 1, 2, 3].map((k) => us0.filter((u) => side(u) === k).sort((a, b) => (k > 1 ? a.p[2] - b.p[2] : a.p[0] - b.p[0]) * (k % 2 ? 1 : -1))).filter((g) => g.length).map((g) => (g.length > 2 ? [g[0], g.at(-1), ...g.slice(1, -1)] : g)), us = groups.flat(), n = us.length, row0 = us[0]?.row === 0;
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
  taps(b, tool, dur, commit, snd) {
    const app = this.app, E = boardsOf(b), pts = []; for (const [s0, t0, s1, t1] of E) for (const f of [0.15, 0.5, 0.85]) { const [x, z] = toWorld(b, s0 + (s1 - s0) * f, t0 + (t1 - t0) * f); pts.push(new V(x, b.top + b.H, z)); } let k = -1;
    new FitJob(app, { steps: [[dur, (u) => { const f = u * pts.length * 0.999, i = Math.floor(f); app.handTools.set(tool, pts[i], UP, null, Math.abs(Math.sin((f - i) * Math.PI)) * 0.6); if (i !== k) { k = i; app.sfx?.play?.(snd === 'wire' ? 'wire' : 'hammer_nail', { at: pts[i], vol: 0.6, gap: 0.08 }); } }]], commit });
  }
  beltForm(rec) {
    const app = this.app, wood = app.formView.boards.material, parts = [], steps = [];
    for (const [s0, t0, s1, t1, ns, nt] of boardsOf(rec)) { const [x0, z0] = toWorld(rec, s0, t0), [x1, z1] = toWorld(rec, s1, t1), [nx, nz] = [rec.u[0] * ns - rec.u[1] * nt, rec.u[1] * ns + rec.u[0] * nt], len = Math.hypot(x1 - x0, z1 - z0); const b = new THREE.Mesh(new THREE.BoxGeometry(len, rec.H + 60 * MM, 25 * MM), wood); b.position.set((x0 + x1) / 2 + nx * 13 * MM, rec.top + rec.H / 2 - 30 * MM, (z0 + z1) / 2 + nz * 13 * MM); b.rotation.y = Math.atan2(-(z1 - z0), x1 - x0); b.visible = false; b.castShadow = true; parts.push(b); const y = b.position.y; steps.push([0.35, (u) => { b.visible = true; b.position.y = y + (1 - ease(u)) * 350 * MM; app.handTools.set('hammer', new V(x0 + (x1 - x0) * u, y, z0 + (z1 - z0) * u), new V(nx, 0, nz), null, Math.abs(Math.sin(u * 12)) * 0.6); if (u >= 1) app.sfx?.play?.('hammer_nail', { at: b.position }); }]); }
    new FitJob(app, { steps, parts, commit: () => app.journal.act('belt-form', {}, app.clock, () => app.objects.add({ ...rec, id: undefined })) });
  }
  beltPour(b) {
    const app = this.app, ch = new BeltChannel(app, b), G = app.concreteGear, n = ch.h.length, cap = b.H / MM, mid = [b.ni / 2, b.nj / 2], ang = ch.P.cells.map(([i, j]) => round1(i - mid[0], j - mid[1], mid[0], mid[1])), ord = ang.map((a, i) => [a, i]).sort((x, y) => x[0] - y[0]);
    const off = () => { G.pump?.setStream(false); G.set(null); app.sfx?.engine?.('pump', 0); };
    new FitJob(app, { steps: [[Math.max(5, Math.min(10, n / 180)), (u) => {
      const f = u * 1.06; for (let k = 0; k < n; k++) { const g = Math.max(0, Math.min(1, (f - ang[k]) / 0.06)); if (g > 0) { ch.h[k] = Math.max(ch.h[k], cap * (u >= 1 ? 1 : g)); ch.sm[k] = g >= 1 ? 0.8 : 0.4; } } ch.show(app.wallView);
      const at = ord[Math.min(n - 1, Math.max(0, ord.findIndex((q) => q[0] >= Math.min(0.999, f - 0.02))))], q = at && ch.point(at[1]); if (q && u < 1) { G.set('hose', q, 0); app.sfx?.engine?.('pump', 0.4); if (G.pump?.ready) G.pump.setStream(true, () => q.y, app.clock, 1 / 40); }
    }], [0.2, () => off()], [1.3, (u) => { const at = ord[Math.min(n - 1, Math.floor(u * n))], q = ch.point(at[1]); G.set('ktrowel', q, u * 6.28); if (u >= 1) for (let k = 0; k < n; k++) ch.sm[k] = 1; }], [0.1, () => off()]], onAbort: () => { off(); app.wallView.beltLive?.delete(b.id); app.wallView.fillDirty = true; }, commit: () => { off(); app.journal.act('belt-pour', {}, app.clock, () => ch.write(app)); } });
  }

  // ---- the roof ------------------------------------------------------------------------------------------------
  roofRec(p) { return this.app.objects.all('proof').find((r) => r.wings.some((w) => Math.hypot(w.cx - p.cx * M, w.cz - p.cz * M) < 2 * M)) || null; }
  _roof(r) {
    const app = this.app, p = this.spec(), O = app.objects; if (!p) return null; const f = this.roofRec(p), RW = app.wallTool.proof;
    if (!f) {
      const H = findHouse(app, new V(p.cx * M, 0, p.cz * M)); if (!H) return null; const rec = { type: 'proof', ...H, ...RW.opts(null), style: p.roof.style, pitch: 30, po: 0, done: { plate: true }, ...(p.roof.style === 'hip' ? {} : { gable: 0 }) };
      return [L('Мауэрлат на пояс', 'The wall plate'), () => {
        // (four beams, one after another, let down and screwed to the belt's studs)
        const w = H.wings[0], hA = w.A - H.T / 2, hB = w.B - H.T / 2, P2 = (a, b, y) => new V(w.cx + w.ux * a - w.uz * b, H.y0 + y * MM, w.cz + w.uz * a + w.ux * b), E = [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]].map((q) => [P2(q[0] * hA, q[1] * hB, 75), P2(q[2] * hA, q[3] * hB, 75)]), parts = [], steps = [];
        for (const [A, B] of E) { const len = A.distanceTo(B), b = new THREE.Mesh(new THREE.BoxGeometry(len, 150 * MM, 150 * MM), app.formView.boards.material); b.position.copy(A).lerp(B, 0.5); b.rotation.y = Math.atan2(-(B.z - A.z), B.x - A.x); b.castShadow = true; b.visible = false; parts.push(b); const y = b.position.y; steps.push([0.6, (u) => { b.visible = true; b.position.y = y + 400 * MM * (1 - ease(u)); if (u >= 1) app.sfx?.play?.('plank', { at: b.position }); }]); const k = Math.max(3, Math.round(len / (0.95 * M))); steps.push([k * 0.16, (u) => { const f = Math.min(k - 1, Math.floor(u * k)), at = A.clone().lerp(B, (f + 0.5) / k).setY(y + 75 * MM); app.handTools.set('driver', at, UP, null, u * 200); app.sfx?.engine?.('fit-driver', u < 0.95 ? 0.12 : 0, 6); }]); }
        new FitJob(app, { steps, parts, commit: () => app.journal.act('proof-plate', {}, app.clock, () => O.add(rec)) }); }];
    }
    const say = { hips: L('Диагональные стропила', 'Hip rafters'), joists: L('Лаги перекрытия', 'Ceiling joists'), ridge: L('Коньковый прогон', 'The ridge purlin'), frame: L('Стропила', 'Rafters'), memb: L('Мембрана', 'The membrane'), battens: L('Обрешётка', 'Battens'), cover: L('Листы кровли', 'The roof sheets'), trim: L('Конёк и планки', 'The ridge and the trims') };
    if (f.gable === 0) return [L('Кладут фронтоны', 'Laying the gables'), () => this.gables(f)];
    const k = stepsOf(f).slice(1).find((q) => f.done?.[q] !== true && !(q === 'memb' && r.bad.includes('memb'))); if (!k) return null;
    return [say[k], () => this.roofStage(f, k)];
  }
  live(f, l) { const W = this.app.wallView; W.liveProof = l ? { ...l, id: f.id } : null; W.proofDirty = true; }
  // the gables, course by course, cut to the slope
  gables(f) {
    const app = this.app, w = f.wings[0], sh = wingShape(f, w), top = sh.ridge - f.y0, n = Math.max(3, Math.ceil(top / (253 * MM))), steps = [];
    for (let i = 1; i <= n; i++) steps.push([0.6, (u) => { const s = i % 2 ? 1 : -1, y = f.y0 + (i - 0.5) * 253 * MM, half = Math.max(0.2 * M, w.B * (1 - i / n)), d = (u * 2 - 1) * half, [a, b, c] = sh.W(s * (w.A - f.T / 2), d, y); app.handTools.set('mallet', new V(a, b + 0.13 * M, c), UP, null, Math.abs(Math.sin(u * Math.PI * 3)) * 0.6); app.sfx?.play?.('block', { at: { x: a, y: b, z: c }, vol: 0.45, gap: 0.2 }); if (u >= 1) this.live(f, { gable: i * 253 * MM }); }]);
    new FitJob(app, { steps, cleanup: () => this.live(f, null), commit: () => app.journal.act('proof-gable', {}, app.clock, () => { app.objects.update(f.id, { gable: null }); this.gablePay(w); }) });
  }
  gablePay(w) { const B = this.app.budget, v = w.B * w.B * 0.577 * 2 / M / M * 0.3; if (B.on) B._pay([{ usd: v / 0.045 / PALLETS.block.n * PALLETS.block.usd, what: PALLETS.block.name }], null); }
  // a stage of the roof as it is done: the joists, the rafters along the ridge; the hip rafters one by one; the membrane in rolls from the eave
  // up; the battens from the eave up; the sheets one by one along the eave, a slope at a time (the realist, 424)
  roofStage(f, k) {
    const app = this.app, steps = [], done = f.done || {}, list = [], ham = (at, d, tool = 'hammer', n = UP) => [d, (u) => { app.handTools.set(tool, at, n, null, tool === 'driver' ? u * 50 : Math.abs(Math.sin(u * Math.PI * 2)) * 0.6); if (tool === 'driver') app.sfx?.engine?.('fit-driver', u < 0.9 ? 0.1 : 0, 6); else if (u >= 1) app.sfx?.play?.('hammer_nail', { at, vol: 0.7 }); }], show = (snd, make) => [0.02, (u) => { if (u < 1) return; make(); this.live(f, { done: { ...done, [k]: list.slice() } }); app.sfx?.play?.(snd, { vol: 0.6, gap: 0.08 }); }];
    const INF = 1e6;
    f.wings.forEach((w, wi) => {
      const sh = wingShape(f, w), a0 = sh.lo, a1 = sh.hi, PL = planes(f, w, sh);
      if (k === 'hips') { for (const e of [0, 1]) if (sh.ends[e] === 'hip') for (const sd of [0, 1]) { const sa = e ? 1 : -1, s = sd ? 1 : -1, lo = [sa * w.A * 0.97, s * w.B * 0.97], up = [sa * (sh.Ra - sh.R), 0], P = ([a, d]) => new V(...sh.W(a, d, sh.top(a, d))); steps.push(show('plank', () => list.push(e * 2 + sd)), ham(P(lo), 0.36), ham(P(up), 0.36)); } return; }
      if (k === 'ridge' || k === 'trim') { steps.push([0.02, (u) => { if (u >= 1) { this.live(f, { done: { ...done, [k]: true } }); app.sfx?.play?.('plank'); } }]); for (let i = 0; i < 5; i++) { const a = a0 + (a1 - a0) * (0.15 + 0.7 * i / 4); steps.push(ham(new V(...sh.W(a, 0, sh.top(a, 0) + 30 * MM)), 0.35, k === 'trim' ? 'driver' : 'hammer')); } return; }
      if (k === 'joists' || k === 'frame') { const n = Math.max(4, Math.round((a1 - a0) / (0.6 * M))); for (let i = 1; i <= n; i++) { const a = a0 + (a1 - a0) * i / n, am = a0 + (a1 - a0) * (i - 0.5) / n; steps.push(show('plank', () => { list[0] = [wi, a0, a]; }));
        for (const s of [-1, 1]) { const q = new V(...(k === 'joists' ? sh.W(am, s * (w.B - f.T / 2), f.y0 + 250 * MM) : sh.W(am, s * w.B * 0.95, sh.top(am, s * w.B * 0.95)))); steps.push(ham(q, 0.17)); } } return; }
      for (const P of PL) {
        const F = frameOf(sh, P), xs = [P.xa(0), P.xa(P.L), P.xb(0), P.xb(P.L)], x0 = Math.min(...xs), x1 = Math.max(...xs), pt = (x, t) => F.pt(Math.max(P.xa(t), Math.min(P.xb(t), x)), t, 60 * MM);
        if (k === 'memb') { const pitch = MEMB.pitch * MM; for (let t = 0, j = 0; t < P.L - 60 * MM; t += pitch, j++) { let id = -1; const m = 5; for (let i = 1; i <= m; i++) { const xe = x0 + (x1 - x0) * (j % 2 ? 1 : i / m); steps.push(show('fabric', () => { if (id < 0) id = list.push(null) - 1; list[id] = [wi, j % 2 ? x1 - (x1 - x0) * i / m : x0, j % 2 ? x1 : xe, P.key, t, Math.min(P.L, t + 1500 * MM)]; }), ham(pt(j % 2 ? x1 - (x1 - x0) * (i - 0.3) / m : x0 + (x1 - x0) * (i - 0.3) / m, Math.min(P.L - 0.1 * M, t + 1.3 * M)), 0.13, 'hammer', F.n)); } } }
        else if (k === 'battens') { const m = Math.max(3, Math.ceil(P.L / (0.7 * M))); let id = -1; for (let i = 1; i <= m; i++) { const te = P.L * i / m; steps.push(show('plank', () => { if (id < 0) id = list.push(null) - 1; list[id] = [wi, x0, x1, P.key, 0, i === m ? INF : te]; })); for (const s of [0.25, 0.75]) steps.push(ham(pt(P.xa(te) + (P.xb(te) - P.xa(te)) * s, te - 0.3 * M), 0.13, 'hammer', F.n)); } }
        else { const W1 = 1100 * MM, m = Math.max(2, Math.ceil((x1 - x0) / W1)); let id = -1; for (let i = 1; i <= m; i++) { const xe = Math.min(x1, x0 + i * W1), xm = xe - W1 / 2; steps.push(show('sheet', () => { if (id < 0) id = list.push(null) - 1; list[id] = [wi, x0, i === m ? x1 + M : xe, P.key, 0, INF]; }), ham(pt(xm, P.L * 0.15), 0.17, 'driver', F.n), ham(pt(xm, P.L * 0.55), 0.17, 'driver', F.n)); } }
      }
    });
    new FitJob(app, { steps, cleanup: () => { this.live(f, null); app.sfx?.engine?.('fit-driver', 0); }, commit: () => { const r = app.objects.get(f.id); if (r) app.journal.act('proof-' + k, {}, app.clock, () => app.objects.update(f.id, { done: { ...r.done, [k]: true } })); } });
  }

  // ---- the windows, the door, the gate -------------------------------------------------------------------------
  missingWins(p) { const app = this.app, P = this.pieces(p); if (!P) return p.ops.filter((o) => o.key); return P.wins.filter((w) => !app.objects.all('window').some((o) => Math.hypot(o.x - w.x, o.z - w.z) < 0.4 * M)); }
  _window() {
    const app = this.app, p = this.spec(); if (!p) return null; const all = p.ops.filter((o) => o.key).length, left = this.missingWins(p), w = left[0]; if (!w) return null; const n = [Math.sin(w.yaw), Math.cos(w.yaw)];
    // (seen from the side it is fitted on — unless the finger has just turned the camera)
    if (performance.now() - this.touchT > 4000) { const g = app.rig.goal, to = w.yaw + 0.45; g.yaw += Math.atan2(Math.sin(to - g.yaw), Math.cos(to - g.yaw)); }
    return [L(`Ставят ${all - left.length + 1} из ${all}`, `Fitting ${all - left.length + 1} of ${all}`), () => {
      const W = app.wallView, ux = Math.cos(w.yaw), uz = -Math.sin(w.yaw), out = new V(n[0], 0, n[1]), hw = w.w / 2 * MM, big = w.w >= 1900, D = 700 * MM; W.liveWin = { ...w, x: w.x + n[0] * D, z: w.z + n[1] * D }; W.dirty = true;
      const grp = () => W._win?.get('live')?.group, put = (d, up, tilt) => { const g = grp(); if (g) { g.position.set(w.x + n[0] * d, w.y + up, w.z + n[1] * d); g.rotation.set(tilt, w.yaw, 0, 'YXZ'); } };
      // (carried in leaning 5° to the fitter, its foot on two blocks first, then stood up into the plane; the level; the screws sideways through the frame)
      const m = Math.max(2, Math.ceil((w.h - 340) / 700) + 1), fix = []; for (const s of [-1, 1]) for (let i = 0; i < m; i++) fix.push([s, 170 + (w.h - 340) * i / (m - 1)]);
      new FitJob(app, { steps: [[big ? 2.1 : 1.5, (u) => { const a = Math.min(1, u / 0.72), d = D * (1 - a) * (1 - a * 0.35); put(d, 25 * MM * (1 - Math.max(0, (u - 0.6) / 0.15 > 1 ? 1 : (u - 0.6) / 0.15)), 0.09 * (1 - ease(Math.max(0, Math.min(1, (u - 0.72) / 0.28))))); if (u >= 1) app.sfx?.play?.('plank', { vol: 0.6 }); }],
        [0.5, () => { put(0, 0, 0); app.handTools.set('level', new V(w.x + n[0] * 40 * MM, w.y + 60 * MM, w.z + n[1] * 40 * MM), UP, out); }],
        ...fix.map(([s, y]) => [0.26, (u) => { const at = new V(w.x + ux * s * (hw - 55 * MM) + n[0] * 45 * MM, w.y + y * MM, w.z + uz * s * (hw - 55 * MM) + n[1] * 45 * MM); app.handTools.set('driver', at, new V(-ux * s, 0, -uz * s), null, u * 60); app.sfx?.engine?.('fit-driver', u < 0.9 ? 0.12 : 0, 6); }]),
        [0.7, (u) => { app.handTools.set('foam', new V(w.x + ux * (2 * u - 1) * hw + n[0] * 60 * MM, w.y + w.h * MM, w.z + uz * (2 * u - 1) * hw + n[1] * 60 * MM), out); app.sfx?.play?.('foam', { gap: 0.5, vol: 0.4 }); }]],
      cleanup: () => { W.liveWin = null; W.dirty = true; }, commit: () => app.journal.act('window', {}, app.clock, () => app.objects.add({ ...w })) });
    }];
  }

  // ---- a fence ---------------------------------------------------------------------------------------------------
  _fence(r) {
    const app = this.app, d = app.levels.def, F = app.wallTool.fence, O = app.objects, s = app.settings; if (d?.job !== 'fence') return null; const f = O.all('fence')[0], [A, B] = endsOf(d);
    if (!f) return [L('Натягивают шнур', 'Pulling the string'), () => {
      const pts = [A, B]; let pegs = pegsFor(pts, 2500); if (d.q.drive) { const k = pegs.findIndex((q) => { const x = pegXZ({ pts }, q.s)[0]; return x > (GATE - 1.6) * M && x < GATE * M; }); if (k > 0) pegs = pegs.map((q, i) => (i === k ? { ...q, s: q.s - 1000 } : q)); }
      const rec = { type: 'fence', v: 2, pts, g: +F._groundOf(pts).toFixed(6), step: 2500, H: 1800, kind: d.q.fill, col: F.col, pegs, rails: [], filled: [], gates: [], done: {} };
      new FitJob(app, { steps: [[1.6, (u) => { const E = [A[0] + (B[0] - A[0]) * Math.max(0.05, u), A[1] + (B[1] - A[1]) * u]; app.gardenView.setLiveFence({ ...rec, pts: [A, E], pegs: pegs.filter((q) => q.s <= d.q.len * 1000 * u) }); app.sfx?.play?.('stake', { gap: 0.25, vol: 0.5 }); }]], cleanup: () => app.gardenView.setLiveFence(null), commit: () => app.journal.act('fence-line', {}, app.clock, () => { F.sel = O.add(rec).id; }) });
    }];
    const P = f.pegs, bays = bays2(f), narrow = bays.filter((b) => b.gate < 0 && !b.railed && b.L >= 800 && b.L <= 1500).sort((a, b) => Math.abs(a.L - 1000) - Math.abs(b.L - 1000))[0], hung = (k) => bays.find((b) => b.gate >= 0 && String(f.gates[b.gate].type).startsWith('wicket') === k), wicket = hung(true) || narrow, drive = d.q.drive ? hung(false) || bays.find((b) => b.L >= 3000 && b.L <= 4500) : null, ways = [wicket, drive].filter(Boolean), n = P.length;
    let i = P.findIndex((q) => !q.hole && !q.pillar); if (i >= 0) return [L(`Бурят ямы: ${i + 1} из ${n}`, `Boring the holes: ${i + 1} of ${n}`), () => F._drill(f, i), 2.2];
    i = P.findIndex((q) => !q.post && !q.pillar); if (i >= 0) return [L(`Ставят столбы: ${i + 1} из ${n}`, `Setting the posts: ${i + 1} of ${n}`), () => { const k = s.postA, by = ways.some((b) => b.a.s === P[i].s || b.b.s === P[i].s); s.postA = r.bad.includes('thin') ? 40 : by && !r.bad.includes('hinge') ? 80 : 60; F._post(f, i); s.postA = k; }, 1.6];
    i = P.findIndex((q) => q.post && !(q.fill >= 1) && q.hole !== 'anchor'); if (i >= 0) return [L(`Бетонируют столбы: ${i + 1} из ${n}`, `Concreting the posts: ${i + 1} of ${n}`), () => { const key = 'F' + f.id, G = app.concreteGear, [x, z] = pegXZ(f, P[i].s), q = new V(x + 90 * MM, f.g + 60 * MM, z), off = () => { G.pump?.setStream(false); G.set(null); app.sfx?.engine?.('pump', 0); app.gardenView.setAnim(key, null); }; new FitJob(app, { steps: [[1.1, (u) => { app.gardenView.setAnim(key, { pour: { i, f: u } }); G.set('hose', q, 0); app.sfx?.engine?.('pump', 0.4); if (G.pump?.ready) G.pump.setStream(u < 0.95, () => q.y - 200 * MM * (1 - u), app.clock, 1 / 40, true); }]], onAbort: off, commit: () => { off(); app.journal.act('fence-conc', {}, app.clock, () => O.update(f.id, { pegs: O.get(f.id).pegs.map((e, k) => (k === i ? { ...e, fill: 1, pourT: +app.clock.toFixed(3) } : e)) })); } }); }];
    const need = bays.filter((b) => !ways.includes(b) && !b.railed); if (need.length) {
      // (a pipe over two bays where the next one is a plain bay too)
      const b = need[0], nx = need[1], b1 = nx && Math.abs(nx.a.s - b.b.s) < 1 && nx.b.s - b.a.s <= 6000 ? nx : b, y = railRows(1800).find((v) => !(f.rails || []).some((o) => Math.abs(o.y - v) < 5 && o.a < b.b.s - 1 && o.b > b.a.s + 1)); if (y != null) return [L('Варят прожилины', 'Welding the rails'), () => F._weld(f, { a: b.a.s, b: b1.b.s, y, sec: 'r4020', side: 1 }), 3];
    }
    if (bays.some((b) => b.railed && !b.filled && b.gate < 0)) return [L('Крепят заполнение', 'Fixing the infill'), () => { s.fenceKind = d.q.fill; F._fill(f); }, 1.3];
    for (const [b, t] of [[wicket, 'wicket'], [drive, 'swing']]) if (b && b.gate < 0) return [t === 'wicket' ? L('Вешают калитку', 'Hanging the wicket') : L('Вешают ворота', 'Hanging the gate'), () => { s.gateType = t; F._gate(f, b.mid); }];
    return null;
  }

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
    if (!(b.fill >= 0.95)) return [L('Льют бетон, правило, уклон', 'Pouring and screeding to a fall'), () => {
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
const STEPS = ['plate', 'joists', 'ridge', 'frame', 'memb', 'battens', 'cover', 'trim'];
// (the crews' pictures: photographs where there are, else a drawing — the owner puts his own under the same names)
export const pic = (kind, tier) => `assets/crews/${CREWS[kind].pic}-${tier ? 'pro' : 'low'}.jpg`;
