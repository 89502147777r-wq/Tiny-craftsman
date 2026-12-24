import * as THREE from 'three';
import { MODEL_SCALE } from '../config.js';
import { FitJob, bring, wait, drill, drive, hammer, part, at } from './fitJob.js';
import { buildFacade, inRegion, nOf, isXps, glueBack, epsTrim, epsOn, W, epsDowels, woolDowels, FACADE, LAYERS, VLAYERS, VENT_SUB, VENT, railCols, bracketRows, bareRegion, onSolid, ventSlot, railsHold, OFF, CELL, PANELS, panelMod, PLASTER_COLOURS, PLASTER_KINDS, ext, recOf, cutPiece, area, slotAt, sameSlot, inR, ck, cij, cellsOf, runsOf } from '../world/facade.js';
// what each layer of the facade sounds like going on
const FACADE_SND = { eps: 'plank', mw: 'plank', glue: 'trowel_tap', mesh: 'tap', emb: 'trowel_tap', pl: 'trowel_tap', fl: 'trowel_tap', pan: 'sheet', vp: 'sheet', mb: 'fabric', br: 'metal_hit', rl: 'metal_hit' };

// The facade done by hand (facade.js), on the outside of the walls:
//   eps  – the boards carried from the tray, one by one, staggered, cut at the openings and
//          the corners; on the glue, five dowels each,
//   glue – the base coat spread with the spatula (the finger drags it over the boards),
//   mesh – the roll of mesh rolled out by the finger, 100 mm overlaps; it hangs loose,
//   emb  – the spatula presses the mesh into the fresh glue and smooths it over,
//   pl   – the plaster put on with the spatula (smooth and wet),
//   fl   – the float rubs it: the texture comes up the way the float goes,
//   pan  – the facade panels carried from the tray onto the insulation.
const S = 1 / 1000 / MODEL_SCALE, MM = (v) => v * S;
const _ray = new THREE.Raycaster();
let _glueMat = null;
const NAME = Object.fromEntries([...LAYERS, ...VLAYERS]);
const BRUSH = { glue: MM(170), emb: MM(170), pl: MM(170), fl: MM(140) };
const UNDER = { glue: 'eps', emb: 'glue', pl: 'emb', fl: 'pl' };

export class FacadeWork {
  constructor(app) { this.app = app; this.drag = null; this.place = null; }
  get layer() { return this.app.settings.facLayer || 'eps'; }
  get isCarry() { return ['eps', 'pan', 'mw', 'vp'].includes(this.layer); }
  get ventKey() { const k = this.app.settings.facVent; return k && VENT(k) ? k : 'porc:concrete'; }
  get variant() { return `${this.app.settings.facTex || 'bark'}:${this.app.settings.facCol || 'white'}`; }
  faces() { return this.app.wallView.facadeFaces(); }
  _rec(F) { return recOf(this.app.objects.all('facade'), F); }
  // the insulation on a face — its boards and the ends of the boards round its corners (facade.js epsOn)
  _eps(F, rec = this._rec(F)) { return epsOn(F, rec, (G) => this._rec(G)); }
  // a panel cut to the insulation under it, across: from where the finger is out to where the
  // insulation stops (a corner's end strip, the edge of what is insulated so far) — as it is cut on
  // site; the whole panel where it is all on insulation; null where there is none
  _panTrim(F, rec, slot, a) {
    const eps = this._eps(F, rec), ys = [];
    for (let y = slot[1] + MM(15); y < slot[3] - MM(10); y += MM(50)) if (!F.topAt || y < F.topAt(a) - MM(20)) ys.push(y);
    if (!ys.length) return slot;
    const on = (x) => ys.every((y) => eps.some((r) => inR(r, x, y)) || F.holes.some((h) => inR(h, x, y)));
    const st = MM(10), x0 = slot[0], x1 = slot[2];
    let c = Math.max(x0 + st / 2, Math.min(x1 - st / 2, a));
    if (!on(c)) { let best = null; for (let x = x0 + st / 2; x < x1; x += st) if (on(x) && (best == null || Math.abs(x - a) < Math.abs(best - a))) best = x; if (best == null) return null; c = best; }
    let lo = c, hi = c;
    while (lo - st > x0 && on(lo - st)) lo -= st;
    while (hi + st < x1 && on(hi + st)) hi += st;
    lo = lo - st / 2 <= x0 + st ? x0 : lo - st / 2; hi = hi + st / 2 >= x1 - st ? x1 : hi + st / 2;
    if (hi - lo < MM(60)) return null;
    return [+lo.toFixed(6), slot[1], +hi.toFixed(6), slot[3]];
  }
  // the face under the finger (at the height of what is on it): the nearest along the ray
  _hit(e, off, only) {
    if (!e || e.clientX === undefined) return null;
    _ray.setFromCamera(this.app.gestures.ndc(e.clientX, e.clientY), this.app.camera);
    const o0 = _ray.ray.origin, d0 = _ray.ray.direction;
    let best = null;
    const coat = ['glue', 'mesh', 'emb', 'pl', 'fl'].includes(this.layer);
    for (const F of only ? [only] : this.faces()) {
      // (a face of its own — a pier, a wall's end, a niche, a slab's edge: boards, brackets, panels too (the owner 2026-12-15: «делай, и по
      // торцам и перекрытиям, но отдельными листами»); not a sliver of a course a little proud — under 50 mm either way)
      if (F.coatOnly && !coat && (F.y1 - F.y0 < MM(50) || F.a1 - F.a0 < MM(50))) continue;
      if (coat && F.region && !F.region.length && !this._rec(F)?.eps?.length) continue;   // (no masonry of its own, not insulated: nothing to coat — the finger goes on to the face behind it, a slab's edge 114 mm back)
      // (a recess's ceiling: the ray in its own upright frame)
      const o = F.Mi ? o0.clone().applyMatrix4(F.Mi) : o0, d = F.Mi ? d0.clone().transformDirection(F.Mi) : d0;
      const nd = d.x * F.nx + d.z * F.nz, c = F.P + F.sg * (off - (this._rec(F)?.bare && off > 0 ? OFF.eps : 0));   // (a bare wall: its coats on the masonry)
      if (Math.abs(nd) < 1e-6 || (only ? false : nd * F.sg > 0)) continue;   // (from the outside)
      // (a coat on a wall with no insulation: the finger on the masonry itself — the ray meets each piece of the face's region in its own plane,
      // the nearest piece it falls on (±30 mm) wins. A face of «Фасад» is one rectangle a wall side: over a niche, an annex, an open corner it
      // stands in front of other masonry, and the finger caught it there — no masonry of its own under the finger, the glue would not go on:
      // the owner 2026-12-15, «в этих местах и не только не наносится клей» — 361 of 808 open faces of his units)
      if (!only && F.region?.length && ((coat && !this._rec(F)?.eps?.length) || (F.coatOnly && !coat))) {
        const m = MM(30);
        for (const q of bareRegion(F)) {
          const cq = F.P + F.sg * (q.d || 0), tq = (cq - (o.x * F.nx + o.z * F.nz)) / nd; if (tq <= 0) continue;
          const xq = o.x + d.x * tq, yq = o.y + d.y * tq, zq = o.z + d.z * tq, aq = xq * F.ux + zq * F.uz;
          if (aq < q[0] - m || aq > q[2] + m || yq < q[1] - m || yq > q[3] + m || (q.gable && yq > F.topAt(aq) + m)) continue;
          if (!best || tq < best.t) best = { F, a: aq, y: yq, t: tq };
        }
        continue;
      }
      const t = (c - (o.x * F.nx + o.z * F.nz)) / nd;
      if (t <= 0) continue;
      const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t, a = x * F.ux + z * F.uz, m = only ? MM(2000) : MM(150);
      // (a bare wall's coats: over its masonry's region, which may reach past the face — a slab's edge, a step)
      let e2 = ext(F, off); const R = !this._rec(F)?.eps?.length && F.region?.length ? bareRegion(F) : null;
      if (R) e2 = [Math.min(e2[0], ...R.map((q) => q[0])), Math.min(e2[1], ...R.map((q) => q[1])), Math.max(e2[2], ...R.map((q) => q[2])), Math.max(e2[3], ...R.map((q) => q[3]))];
      if (a < e2[0] - m || a > e2[2] + m || y < e2[1] - m || y > e2[3] + m) continue;
      if (!best || t < best.t) best = { F, a, y, t };
    }
    return best;
  }
  _save(F, patch, label) {
    const app = this.app, r = this._rec(F);
    const rec = { ux: F.ux, uz: F.uz, sg: F.sg, P: F.P, y0: F.y0, ...(F.ceil ? { ceil: F.ceil } : {}), ...(F.isRev ? { rev: 1 } : {}), ...(r || {}), ...patch };
    delete rec.id;
    app.journal.act(label, {}, app.clock, () => { if (r) app.objects.update(r.id, rec); else app.objects.add({ type: 'facade', ...rec }); });
  }
  _live(F, live) { const v = this.app.wallView; v.liveFacade = F && live ? { key: F.key, ...live } : null; v.facadeDirty ||= 'part'; }

  // what is under a cell (its middle) — for the coats
  _under(F, rec, layer, live) {
    const eps = rec?.eps || [], mesh = rec?.mesh || [];
    const glue = cellsOf(rec?.glue), emb = cellsOf(rec?.emb), pl = Object.values(rec?.pl || {}).map(cellsOf), pan = rec?.pan || [], under = this._eps(F, rec);
    // (a bare wall: the coats on its masonry — a cell with any part over the region of this face (coatRegion.js), not the face's rectangle:
    // over an open corner it was air, at a slab's edge or a step the coat stopped short, 2026-12-13)
    // (a face with no masonry of its own (its region empty — a face of «Фасад» 114 mm off a slab's edge, the owner's house): nothing to coat
    // bare — the coat went on over its rectangle, in the air, 2026-12-15)
    const reg = (rec?.bare || (layer === 'glue' && !rec?.eps?.length)) && F.region ? F.region : null;
    return (k) => {
      const [i, j] = cij(k), a = (i + 0.5) * CELL, y = (j + 0.5) * CELL;
      if (reg) { if (!reg.length || !inRegion(F, i * CELL, j * CELL, (i + 1) * CELL, (j + 1) * CELL)) return false; }
      else if (!cutPiece(F, [a - 1e-7, y - 1e-7, a + 1e-7, y + 1e-7], OFF.fin).length) return false;   // (an opening, off the face)
      if (layer === 'glue' && F.epsY && (y < F.epsY[0] || y > F.epsY[1])) return true;   // (a recess's ceiling past its boards: under the front's boards — 380)
      if (pan.some((p) => inR(p, a, y))) return false;
      if (layer === 'glue') return !!rec?.bare || under.some((r) => inR(r, a, y));   // (a bare wall: anywhere on the masonry)
      if (layer === 'emb') return glue.has(k) && mesh.some((r) => inR(r, a, y));
      if (layer === 'pl') return emb.has(k) && mesh.some((r) => inR(r, a, y));
      if (layer === 'fl') return pl.some((s) => s.has(k)) || (live && live.has(k));
      return false;
    };
  }

  // ---- the spatula, the float, the roll: the finger on the wall ----
  down(p, e) {
    const app = this.app, L = this.layer;
    if (this.areaMode) return this._areaDown(e);
    if (this.isCarry) { app.ui.toast(`${NAME[L]}: тяните ${L === 'eps' ? 'лист' : L === 'mw' ? 'плиту' : 'панель'} из лотка справа на стену`); return true; }
    if (L === 'br' || L === 'rl') return this._ventDown(e);
    const off = L === 'mesh' ? OFF.loose : L === 'mb' ? OFF.mb : L === 'glue' ? OFF.eps : OFF.glue;
    const h = this._hit(e, off);
    if (!h) { app.ui.toast(this.faces().length ? 'Ведите по наружной стороне стены' : 'Фасад — по наружным стенам: сначала кладка'); return true; }
    let rec = this._rec(h.F);
    // (no insulation on this wall at all: the base coat goes on the masonry itself — plastered without insulation, the owner)
    if (L === 'glue' && !rec?.eps?.length && !rec?.bare) {   // (its own boards: the ends of the next wall's boards round the corner do not make it insulated)
      this._save(h.F, { bare: true }, 'facade-bare'); rec = this._rec(h.F);
      app.ui.toast('Стена без утеплителя: базовый слой — прямо по кладке, дальше сетка и штукатурка');
    }
    const need = { glue: [rec?.bare || this._eps(h.F, rec).length, 'Клей — по утеплителю: сначала листы ППС'], mesh: [rec?.glue?.length, 'Сетку кладут в свежий клей: сначала клей шпателем'], emb: [rec?.mesh?.length, 'Сначала раскатайте сетку по клею'], pl: [rec?.emb?.length, 'Штукатурка — по базовому слою: сетку вдавить в клей шпателем'], fl: [Object.keys(rec?.pl || {}).length, 'Затирают свежую штукатурку: сначала нанесите её шпателем'], mb: [rec?.mw?.length, 'Мембрану натягивают по минвате: сначала плиты утеплителя'] }[L];
    if (need && !need[0]) { app.ui.toast(need[1]); return true; }
    this.drag = { F: h.F, rec, off, a0: h.a, y0: h.y, a: h.a, y: h.y, cells: new Set(), da: 0, dy: 0 };
    if (L !== 'mesh' && L !== 'mb') { this.drag.ok = this._under(h.F, rec, L, this.drag.cells); this._dab(h.a, h.y); }
    this._show();
    app.sfx?.play?.(FACADE_SND[L] || 'tap');
    return true;
  }
  move(p, e) {
    const d = this.drag;
    if (!d) return;
    // (the float, the brush, the roller going over the wall)
    { const L = this.layer, snd = { glue: 'plaster', emb: 'trowel', pl: 'plaster', fl: 'plaster', mb: 'fabric' }[L]; if (snd) this.app.sfx?.loop?.('facade-work', snd, 0.55, 1, null, true); }
    const h = this._hit(e, d.off, d.F);
    if (!h) return;
    const L = this.layer;
    if (d.area) { d.a = h.a; d.y = h.y; this._areaShow(); return; }
    if (d.vent) { this._ventMove(h); return; }
    if (L === 'mesh' || L === 'mb') { d.a = h.a; d.y = h.y; d.rect = this._strip(d); }
    else {
      // the dabs along the way (no gaps when the finger is quick)
      const n = Math.ceil(Math.hypot(h.a - d.a, h.y - d.y) / (CELL * 0.7));
      for (let k = 1; k <= n; k++) this._dab(d.a + (h.a - d.a) * k / n, d.y + (h.y - d.y) * k / n);
      d.da += Math.abs(h.a - d.a); d.dy += Math.abs(h.y - d.y);
      d.a = h.a; d.y = h.y;
    }
    this._show();
  }
  _dab(a, y) {
    const d = this.drag, R = BRUSH[this.layer], e = ext(d.F, OFF.fin);
    // near an end / the top / the bottom of the wall the spatula runs out to it (no strip left)
    const near = R * 1.3, aa = a - e[0] < near ? e[0] : e[2] - a < near ? e[2] : null, yy = y - e[1] < near ? e[1] : e[3] - y < near ? e[3] : null;
    const i0 = Math.floor((Math.min(a - R, aa ?? Infinity)) / CELL), i1 = Math.floor(Math.max(a + R, aa ?? -Infinity) / CELL), j0 = Math.floor(Math.min(y - R, yy ?? Infinity) / CELL), j1 = Math.floor(Math.max(y + R, yy ?? -Infinity) / CELL);
    // the spatula is wide and short: an ellipse 2 : 1 across the stroke
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const ca = (i + 0.5) * CELL, cy = (j + 0.5) * CELL;
      // (towards the edge it reaches: measured from the edge band)
      const pa = aa != null && (aa < a ? ca < a : ca > a) ? a + Math.sign(ca - a) * Math.max(0, Math.abs(ca - a) - Math.abs(aa - a)) : ca;
      const py = yy != null && (yy < y ? cy < y : cy > y) ? y + Math.sign(cy - y) * Math.max(0, Math.abs(cy - y) - Math.abs(yy - y)) : cy;
      const da = (pa - a) / R, dy = (py - y) / (R * 0.6);
      if (da * da + dy * dy > 1) continue;
      const k = ck(i, j);
      if (!d.cells.has(k) && d.ok(k)) d.cells.add(k);
    }
  }
  _show() {
    const d = this.drag, L = this.layer;
    if (L === 'mesh' || L === 'mb') {
      this._live(d.F, { layer: L, rect: d.rect, vert: d.vert, end: d.end, tool: d.rect && L === 'mesh' ? { kind: 'roll' } : null });
      if (d.rect) this.app.ui.showMeasure(`${L === 'mb' ? 'Мембрана' : 'Сетка'}: полоса ${((d.vert ? d.rect[3] - d.rect[1] : d.rect[2] - d.rect[0]) / S / 1000).toFixed(2)} м`.replace('.', ','));
      return;
    }
    this._live(d.F, { layer: L, cells: [...d.cells], variant: this.variant, dir: d.dy >= d.da ? 'v' : 'h', tool: { kind: L === 'fl' ? 'float' : 'spatula', a: d.a, y: d.y } });
  }
  up() {
    const d = this.drag, app = this.app, L = this.layer;
    this.drag = null; this._live(null); app.ui.hideMeasure();
    if (!d) return;
    const F = d.F, rec = this._rec(F) || {};
    if (d.area) { this._areaUp(d); return; }
    if (d.vent) { this._ventUp(d, rec); return; }
    if (L === 'mb') {
      if (!d.rect) { app.ui.toast('Мембрана: проведите пальцем вдоль стены — рулон 1,5 м раскатается по минвате'); return; }
      this._save(F, { mb: [...(rec.mb || []), d.rect] }, 'facade-membrane');
      app.ui.toast('Мембрана натянута по минвате, нахлёст 100 мм, прихвачена дюбелями — дальше направляющие');
      return;
    }
    if (L === 'mesh') {
      if (!d.rect) { app.ui.toast('Сетка: проведите пальцем вдоль стены — сверху вниз, рулон раскатается за ним'); return; }
      this._save(F, { mesh: [...(rec.mesh || []), d.rect] }, 'facade-mesh');
      app.ui.toast('Сетка раскатана по клею, нахлёст 100 мм — она пока висит: вдавите её шпателем («Вдавить сетку»)');
      return;
    }
    if (!d.cells.size) { app.ui.toast({ glue: 'Здесь нет утеплителя под клей', emb: 'Здесь нет сетки на свежем клею', pl: 'Здесь нет готового базового слоя', fl: 'Здесь нет свежей штукатурки' }[L]); return; }
    const add = (runs) => runsOf(new Set([...cellsOf(runs), ...d.cells]));
    if (L === 'glue') this._save(F, { glue: add(rec.glue) }, 'facade-glue');
    else if (L === 'emb') this._save(F, { emb: add(rec.emb) }, 'facade-embed');
    else if (L === 'pl') {
      // over the old: this colour now, wet again
      const pl = {}, v = this.variant;
      for (const [k, runs] of Object.entries(rec.pl || {})) { const s = new Set([...cellsOf(runs)].filter((c) => !d.cells.has(c))); if (s.size) pl[k] = runsOf(s); }
      pl[v] = runsOf(new Set([...(pl[v] ? cellsOf(pl[v]) : []), ...d.cells]));
      const fl = { v: runsOf(new Set([...cellsOf(rec.fl?.v)].filter((c) => !d.cells.has(c)))), h: runsOf(new Set([...cellsOf(rec.fl?.h)].filter((c) => !d.cells.has(c)))) };
      this._save(F, { pl, fl }, 'facade-plaster');
    } else if (L === 'fl') {
      const dir = d.dy >= d.da ? 'v' : 'h', other = dir === 'v' ? 'h' : 'v';
      const fl = { [dir]: add(rec.fl?.[dir]), [other]: runsOf(new Set([...cellsOf(rec.fl?.[other])].filter((c) => !d.cells.has(c)))) };
      this._save(F, { fl }, 'facade-float');
    }
    const r2 = this._rec(F), left = this._left(F, r2, L);
    app.ui.toast({
      glue: 'Клей нанесён шпателем — пока свежий, раскатайте сетку',
      emb: 'Сетка вдавлена в клей и приглажена шпателем',
      pl: `Штукатурка «${PLASTER_KINDS[this.app.settings.facTex || 'bark']}», ${PLASTER_COLOURS[this.app.settings.facCol || 'white'][0].toLowerCase()} — нанесена; затирайте тёркой, пока не схватилась`,
      fl: `Затёрли ${d.dy >= d.da ? 'вверх-вниз' : 'по кругу вдоль'} — проявилась фактура`,
    }[L] + (left != null ? ` · осталось ${left} %` : ''));
  }
  // ---- the brackets and the rails: the finger along the wall ----
  _ventDown(e) {
    const app = this.app, L = this.layer, h = this._hit(e, L === 'br' ? 0 : OFF.rl);
    if (!h) { app.ui.toast(this.faces().length ? 'Ведите по наружной стороне стены' : 'Фасад — по наружным стенам: сначала кладка'); return true; }
    const rec = this._rec(h.F);
    if (rec?.eps?.length || rec?.pan?.length) { app.ui.toast('Здесь мокрый фасад — вентфасад на него не делают'); return true; }
    if (L === 'rl' && !rec?.br?.length) { app.ui.toast('Направляющие ставят на кронштейны: сначала кронштейны'); return true; }
    this.drag = { F: h.F, vent: true, rec, off: L === 'br' ? 0 : OFF.rl, pts: new Map(), a0: h.a, y0: h.y, a: h.a, y: h.y, cols: railCols(h.F), rows: bracketRows(h.F) };
    this._ventMove(h);
    return true;
  }
  _ventMove(h) {
    const d = this.drag, F = d.F, L = this.layer;
    if (L === 'br') {
      // the nodes near the finger's way get a bracket (not in an opening, not twice)
      const n = Math.ceil(Math.hypot(h.a - d.a, h.y - d.y) / MM(100)) || 1, have = d.rec?.br || [];
      for (let k = 0; k <= n; k++) {
        const a = d.a + (h.a - d.a) * k / n, y = d.y + (h.y - d.y) * k / n;
        for (const ca of d.cols) for (const ry of d.rows) {
          if (Math.hypot(ca - a, ry - y) > MM(320)) continue;
          const key = ca.toFixed(5) + ':' + ry.toFixed(5);
          if (d.pts.has(key) || have.some(([ba, by]) => Math.abs(ba - ca) < MM(5) && Math.abs(by - ry) < MM(5))) continue;
          if (!cutPiece(F, [ca - MM(30), ry - MM(60), ca + MM(30), ry + MM(60)], 0).length || F.holes.some((q) => ca > q[0] - MM(60) && ca < q[2] + MM(60) && ry > q[1] - MM(80) && ry < q[3] + MM(80))) continue;   // (an opening: none in it, 60 mm off its edge)
          if (F.topAt && ry > F.topAt(ca) - MM(120)) continue;
          if (!onSolid(F, ca, ry)) continue;   // (a frame: on the concrete, 50 off its edges)
          d.pts.set(key, [ca, ry]);
        }
      }
      d.a = h.a; d.y = h.y;
      this._live(F, { layer: 'br', pts: [...d.pts.values()] });
      return;
    }
    // a rail: on the line of brackets nearest the finger, from where it went down to where it is
    d.a = h.a; d.y = h.y;
    const ca = d.cols.reduce((b, c) => (Math.abs(c - d.a0) < Math.abs(b - d.a0) ? c : b), d.cols[0]), e = ext(F, OFF.rl);
    let y0 = Math.min(d.y0, h.y), y1 = Math.max(d.y0, h.y);
    if (y0 - e[1] < MM(400)) y0 = e[1] + MM(20); if (e[3] - y1 < MM(400)) y1 = e[3] - MM(20);
    if (F.topAt) y1 = Math.min(y1, F.topAt(ca) - MM(20));
    const on = (d.rec?.br || []).filter(([ba, by]) => Math.abs(ba - ca) < MM(5) && by >= y0 - MM(60) && by <= y1 + MM(60)).length;
    d.rail = y1 - y0 > (F.frame ? MM(140) : MM(300)) ? [ca, +y0.toFixed(6), +y1.toFixed(6)] : null; d.on = on;   // (a frame's slab band: a short rail on one bracket)
    this._live(F, { layer: 'rl', rail: d.rail });
    if (d.rail) this.app.ui.showMeasure(`Направляющая ${((y1 - y0) / S / 1000).toFixed(2).replace('.', ',')} м — на ${on} кронштейн${on === 1 ? 'е' : 'ах'}`);
  }
  _ventUp(d, rec) {
    const app = this.app, L = this.layer, F = d.F;
    if (L === 'br') {
      if (!d.pts.size) { app.ui.toast('Здесь кронштейны уже стоят (или проём)'); return; }
      const pts = [...d.pts.values()];
      this._fitBrackets(F, pts, () => {
        this._save(F, { br: [...(this._rec(F)?.br || []), ...pts] }, 'facade-brackets');
        app.ui.toast(`Кронштейнов: ${pts.length} — на анкер-дюбели, паронитовая прокладка от мостика холода`);
      });
      return;
    }
    if (!d.rail) { app.ui.toast('Направляющая: проведите пальцем вверх или вниз вдоль линии кронштейнов'); return; }
    if (d.on < 2) { app.ui.toast('Направляющую крепят минимум на два кронштейна — продлите её'); return; }
    // (cut at the openings: the rail stops 20 mm short of an opening, goes on over it)
    let pieces = [[d.rail[1], d.rail[2]]];
    for (const q of F.holes) if (d.rail[0] > q[0] - MM(40) && d.rail[0] < q[2] + MM(40)) pieces = pieces.flatMap(([y0, y1]) => (q[3] <= y0 || q[1] >= y1 ? [[y0, y1]] : [[y0, q[1] - MM(20)], [q[3] + MM(20), y1]]).filter(([p, r]) => r - p > MM(200)));
    const old = (rec.rl || []).filter(([a, y0, y1]) => !(Math.abs(a - d.rail[0]) < MM(5) && pieces.some(([p, r]) => Math.min(r, y1) > Math.max(p, y0))));
    this._save(F, { rl: [...old, ...pieces.map(([y0, y1]) => [d.rail[0], +y0.toFixed(6), +y1.toFixed(6)])] }, 'facade-rail');
    app.ui.toast(`Направляющая на ${d.on} кронштейнах — на заклёпки, зазор 40 мм за панелями`);
  }
  // the share of the face's insulation not done yet in this layer
  _left(F, rec, L) {
    const eps = this._eps(F, rec), all = area(eps);
    if (!all) return null;
    const set = L === 'glue' ? cellsOf(rec.glue) : L === 'emb' ? cellsOf(rec.emb) : L === 'pl' ? new Set(Object.values(rec.pl || {}).flatMap((r) => [...cellsOf(r)])) : new Set([...cellsOf(rec.fl?.v), ...cellsOf(rec.fl?.h)]);
    return Math.max(0, Math.round((1 - set.size * CELL * CELL / all) * 100));
  }
  // the strip of mesh being rolled out: 1 m wide along the drag, snapped to the strip beside
  // it with its overlap and to the ends of the face; cut where the face ends
  _strip(d) {
    const mbL = this.layer === 'mb', F = d.F, W = MM(mbL ? VENT_SUB.mbW : FACADE.meshW), lap = MM(mbL ? VENT_SUB.mbLap : FACADE.meshLap), da = d.a - d.a0, dy = d.y - d.y0;
    // (a bare wall: the strip runs over its masonry's whole region — past the face's rectangle onto a slab's edge, a step: wherever the glue is)
    const R = !mbL && this._rec(F)?.bare && F.region?.length ? bareRegion(F) : null, e0 = ext(F, mbL ? OFF.mb : OFF.loose);
    const e = R ? [Math.min(e0[0], ...R.map((q) => q[0])), Math.min(e0[1], ...R.map((q) => q[1])), Math.max(e0[2], ...R.map((q) => q[2])), Math.max(e0[3], ...R.map((q) => q[3]))] : e0;
    if (Math.hypot(da, dy) < MM(150)) return null;
    if (d.vert == null) d.vert = Math.abs(dy) >= Math.abs(da);
    const V = d.vert, lo = V ? e[0] : e[1], hi = V ? e[2] : e[3], amin = V ? e[1] : e[0], amax = V ? e[3] : e[2], snap = MM(450);
    const acr = V ? d.a0 : d.y0;
    let c0 = acr - W / 2;
    if (Math.abs(acr - lo) < W / 2) c0 = lo; else if (Math.abs(acr - hi) < W / 2) c0 = hi - W;
    // to the strip beside it with the overlap: the nearest place that does not cover a strip again
    const prev = (this._rec(F)?.[mbL ? 'mb' : 'mesh'] || []).filter((r) => (r[3] - r[1] > r[2] - r[0]) === V).map((r) => (V ? [r[0], r[2]] : [r[1], r[3]]));
    const free = (x) => prev.every(([e0, e1]) => Math.min(e1, x + W) - Math.max(e0, x) <= lap + MM(5));
    let best = null;
    for (const [e0, e1] of prev) for (const x of [e1 - lap, e0 + lap - W]) if (Math.abs(x - c0) < snap && free(x) && (!best || Math.abs(x - c0) < Math.abs(best - c0))) best = x;
    if (best != null) c0 = best;
    let c1 = c0 + W; c0 = Math.max(c0, lo); c1 = Math.min(c1, hi);
    let a0 = Math.min(V ? d.y0 : d.a0, V ? d.y : d.a), a1 = Math.max(V ? d.y0 : d.a0, V ? d.y : d.a);
    if (a0 - amin < snap) a0 = amin; if (amax - a1 < snap) a1 = amax;
    a0 = Math.max(a0, amin); a1 = Math.min(a1, amax);
    if (a1 - a0 < MM(150) || c1 - c0 < MM(100)) return null;
    d.end = (V ? d.y : d.a) > (V ? d.y0 : d.a0) ? a1 : a0;
    return (V ? [c0, a0, c1, a1] : [a0, c0, a1, c1]).map((v) => +v.toFixed(6));
  }

  // ---- the boards and the panels: carried from the tray ----
  carryMove(p, e) {
    const L = this.layer, h = this._hit(e, L === 'eps' ? 0 : OFF.eps);
    this.place = null;
    if (!h) { this._live(null); return null; }
    const V = L === 'mw' || L === 'vp', key = L === 'vp' ? this.ventKey : this.app.settings.facPanel || 'stone:sandstone', md = L === 'mw' ? [VENT_SUB.mwL, VENT_SUB.mwW] : panelMod(key);
    const F = h.F, rec = this._rec(F), off = L === 'eps' ? OFF.eps : L === 'mw' ? OFF.mw : L === 'vp' ? OFF.vent : OFF.pan;
    let slot = V ? ventSlot(F, h.a, h.y, L, md) : slotAt(F, h.a, h.y, L, md);
    if (L === 'pan') slot = this._panTrim(F, rec, slot, h.a) || slot;   // (cut to the insulation under it)
    const piece = cutPiece(F, slot, off), full = L === 'eps' ? MM(FACADE.epsL) * MM(FACADE.epsW) : MM(md[0]) * MM(md[1]);
    const why = this._why(F, rec, L, slot, piece);
    const cut = !why && Math.abs(area(piece) - full) > full * 0.01;
    this.place = { F, slot, why, cut, size: piece.length ? [Math.round((Math.max(...piece.map((r) => r[2])) - Math.min(...piece.map((r) => r[0]))) / S), Math.round((Math.max(...piece.map((r) => r[3])) - Math.min(...piece.map((r) => r[1]))) / S)] : [0, 0] };
    this._live(F, { layer: L, slot, ok: !why, key });
    return { ok: !why, why, cut };
  }
  // why a piece cannot go in a slot (null: it can); more: the pieces chosen with it (an area)
  _why(F, rec, L, slot, piece, more = []) {
    let why = null;
    const over = (s) => sameSlot(s, slot) || Math.min(s[2], slot[2]) - Math.max(s[0], slot[0]) > MM(20) && Math.min(s[3], slot[3]) - Math.max(s[1], slot[1]) > MM(20) && (L === 'pan' || more.includes(s));
    if (!piece.length) why = 'Здесь проём — лист не нужен';
    else if ((rec?.[L] || []).some(over) || more.some(over)) why = 'Это место уже закрыто';
    else if ((L === 'eps' || L === 'mw') && rec?.bare && (rec.glue?.length || rec.mesh?.length || Object.keys(rec.pl || {}).length)) why = 'Эта стена штукатурится без утеплителя: сначала снимите слои («Удалить»)';
    else if (L === 'mw' && (rec?.eps?.length || rec?.pan?.length)) why = 'Здесь мокрый фасад — вентфасад на него не делают';
    else if (L === 'mw' && !(rec?.br || []).some(([a, y]) => inR([slot[0] - MM(300), slot[1] - MM(800), slot[2] + MM(300), slot[3] + MM(800)], a, y))) why = 'Сначала кронштейны: минвату ставят между ними (они проходят сквозь плиту)';
    else if (L === 'vp' && !railsHold(rec, piece, F)) why = 'Панель крепят к направляющим: под ней нужно минимум две (на её краях — на стыках)';
    else if (L === 'pan') {
      // on the insulation, not over the plaster
      // (its points under the face's top: by a gable's slope the panel is cut along it)
      const pts = piece.flatMap((r) => [[(r[0] + r[2]) / 2, (r[1] + r[3]) / 2], [r[0] + MM(60), r[1] + MM(60)], [r[2] - MM(60), r[3] - MM(60)], [r[0] + MM(60), r[3] - MM(60)], [r[2] - MM(60), r[1] + MM(60)]])
        .filter(([a, y]) => !F.topAt || y < F.topAt(a) - MM(20)).slice(0, 5);
      const eps = this._eps(F, rec), pl = Object.values(rec?.pl || {}).map(cellsOf);
      if (!pts.every(([a, y]) => eps.some((r) => inR(r, a, y)))) why = 'Панели вешают на утеплитель: сначала листы ППС';
      else if (pts.some(([a, y]) => pl.some((s) => s.has(ck(Math.floor(a / CELL), Math.floor(y / CELL)))))) why = 'Здесь уже штукатурка';
    }
    return why;
  }

  // ---- an area (as a course of blocks): the finger draws a rectangle on the wall, the boards /
  // the slabs / the panels go on all over it — staggered as by hand, cut at the openings — quicker,
  // one after the other, as one entry ----
  get areaMode() { return !!this.app.settings.facArea && this.isCarry; }
  _areaSlots(F, rect) {
    const L = this.layer, V = L === 'mw' || L === 'vp', key = L === 'vp' ? this.ventKey : this.app.settings.facPanel || 'stone:sandstone', md = L === 'eps' ? [FACADE.epsL, FACADE.epsW] : L === 'mw' ? [VENT_SUB.mwL, VENT_SUB.mwW] : panelMod(key);
    const off = L === 'eps' ? OFF.eps : L === 'mw' ? OFF.mw : L === 'vp' ? OFF.vent : OFF.pan, rec = this._rec(F), out = [];
    const [a0, y0, a1, y1] = rect, sa = MM(md[0]) / 4, sy = MM(md[1]) / 2, fe = ext(F, L === 'eps' || L === 'mw' ? 0 : OFF.eps);
    // (looked for every quarter board and half a row — and at the area's very edges: the last piece of a row past the last step, the top
    // row under a slab 92 mm high, were never looked at)
    const steps = (lo, hi, st) => { const l = []; for (let v = lo + st / 2; v <= hi; v += st) l.push(v); l.push(lo + MM(1), hi - MM(1)); return l; };
    const As = steps(a0, a1, sa);
    for (const y of steps(y0, y1, sy)) for (const a of As) {
      let slot = V ? ventSlot(F, a, y, L, md) : slotAt(F, a, y, L, md);
      // (the boards of insulation: as laid out for the face — the corners in turn, no piece under 200 mm (facade.js epsRow); a slab of wool
      // narrower than the face: one a row, cut to its width)
      if (L === 'mw' && fe[2] - fe[0] <= MM(md[0]) + MM(1)) slot = [fe[0], slot[1], fe[0] + MM(md[0]), slot[3]];
      if (L === 'pan') slot = this._panTrim(F, rec, slot, a) || slot;
      const ca = (slot[0] + slot[2]) / 2, cy = (slot[1] + slot[3]) / 2;
      // (its middle in the area — or, the area narrower than a board (a pier, a cheek's end, 300 wide), the board over it: else
      // every other row of the bond, its boards' middles off the face, was left out — the end in pieces, the realist)
      const narrowA = a1 - a0 < slot[2] - slot[0] - MM(1) && slot[0] < a0 + MM(1) && slot[2] > a1 - MM(1);
      const narrowY = y1 - y0 < slot[3] - slot[1] - MM(1) && slot[1] < y0 + MM(1) && slot[3] > y1 - MM(1);   // (a band lower than a panel — a slab's edge)
      // (at the face's own end — a corner, the end of a wall: the last board of a row cut to what is left, however little: by its middle
      // only, the piece left by the bond at a corner (a 149 mm end of a 4,15 m wall) was dropped every other row — a hole up the corner,
      // the glue and the mesh had nothing to go on: the owner)
      const endA = (slot[0] < a0 && a0 <= fe[0] + MM(1) && slot[2] - a0 > MM(20)) || (slot[2] > a1 && a1 >= fe[2] - MM(1) && a1 - slot[0] > MM(20));
      const endY = (slot[1] < y0 && y0 <= fe[1] + MM(1) && slot[3] - y0 > MM(20)) || (slot[3] > y1 && y1 >= fe[3] - MM(1) && y1 - slot[1] > MM(20));
      if ((!narrowA && !endA && (ca < a0 - MM(40) || ca > a1 + MM(40))) || (!narrowY && !endY && (cy < y0 - MM(40) || cy > y1 + MM(40)))) continue;
      if (out.some((q) => sameSlot(q, slot))) continue;
      const piece = cutPiece(F, slot, off);
      if (!this._why(F, rec, L, slot, piece, out)) out.push(slot);
    }
    // (bottom up, along each row: as they go on)
    out.sort((p, q) => p[1] - q[1] || (p[0] - q[0]) * (F.ru || 1));
    return { slots: out, key };
  }
  _areaDown(e) {
    const L = this.layer, h = this._hit(e, L === 'eps' || L === 'mw' ? 0 : OFF.eps);
    if (!h) { this.app.ui.toast(this.faces().length ? 'Проведите по наружной стороне стены — от угла до угла участка' : 'Фасад — по наружным стенам: сначала кладка'); return true; }
    this.drag = { area: true, F: h.F, off: L === 'eps' || L === 'mw' ? 0 : OFF.eps, a0: h.a, y0: h.y, a: h.a, y: h.y };
    this._areaShow();
    return true;
  }
  _areaRect(d) { const e = ext(d.F, d.off), snap = MM(250); let a0 = Math.min(d.a0, d.a), a1 = Math.max(d.a0, d.a), y0 = Math.min(d.y0, d.y), y1 = Math.max(d.y0, d.y); if (a0 - e[0] < snap) a0 = e[0]; if (e[2] - a1 < snap) a1 = e[2]; if (y0 - e[1] < snap) y0 = e[1]; if (e[3] - y1 < snap) y1 = e[3]; return [a0, y0, a1, y1]; }
  _areaShow() {
    const d = this.drag, r = this._areaRect(d), A = this._areaSlots(d.F, r);
    d.rect = r; d.slots = A.slots; d.key = A.key;
    this._live(d.F, { layer: this.layer, area: r, extra: A.slots.map((q) => (this.layer === 'pan' || this.layer === 'vp' ? [...q, A.key] : q)), extraGhost: true });
    this.app.ui.showMeasure(`Участок ${((r[2] - r[0]) / S / 1000).toFixed(2).replace('.', ',')} × ${((r[3] - r[1]) / S / 1000).toFixed(2).replace('.', ',')} м — ${A.slots.length} шт.`);
  }
  _areaUp(d) {
    const app = this.app, L = this.layer, F = d.F;
    if (!d.slots?.length) { app.ui.toast('Здесь класть нечего: участок уже закрыт, проём или нет основания'); return; }
    const slots = d.slots, key = d.key, list = L === 'pan' || L === 'vp' ? slots.map((q) => [...q, key]) : slots;
    let shown = 0;
    const steps = list.map((_, i) => [0.14, (u) => { if (u >= 1 && shown <= i) { shown = i + 1; this._live(F, { layer: L, extra: list.slice(0, shown) }); app.sfx?.play?.(FACADE_SND[L] || 'tap'); } }]);
    new FitJob(app, {
      steps,
      cleanup: () => this._live(null),
      commit: () => {
        const r = this._rec(F) || {};
        this._save(F, { [L]: [...(r[L] || []), ...list], ...(L === 'eps' || L === 'mw' ? { bare: false } : {}) }, 'facade-area-' + L);
        app.ui.toast(`${{ eps: 'Листов ППС', mw: 'Плит минваты', pan: 'Панелей', vp: 'Панелей' }[L]}: ${list.length} — по участку, швы вразбежку, у проёмов подрезаны${L === 'eps' ? '; на клей и по 5 дюбелей' : L === 'mw' ? '; по 2 тарельчатых дюбеля' : ''}`);
      },
    });
  }
  carryDrop() {
    const app = this.app, P = this.place, L = this.layer;
    this.place = null; this._live(null);
    if (!P) { app.ui.toast(`${L === 'eps' ? 'Лист утеплителя' : 'Панель'} — на наружную сторону стены`); return; }
    if (P.why) { app.ui.toast(P.why); return; }
    const F = P.F, rec = () => this._rec(F) || {};
    if (L === 'mw') {
      this._fit(P, 'mw', null, () => {
        this._save(F, { mw: [...(rec().mw || []), P.slot], bare: false }, 'facade-wool');
        app.ui.toast(`Плита минваты ${P.size[0]} × ${P.size[1]} × 100${P.cut ? ' — подрезана по месту' : ''}: надрезана под кронштейны, 2 тарельчатых дюбеля`);
      });
    } else if (L === 'vp') {
      const key = this.ventKey, kind = key.split(':')[0];
      this._fit(P, 'vp', key, () => {
        this._save(F, { vp: [...(rec().vp || []), [...P.slot, key]] }, 'facade-vent');
        app.ui.toast(`${PANELS[key][0]}: ${P.size[0]} × ${P.size[1]} мм${P.cut ? ' — подрезана' : ''} — ${{ porc: 'на кляммеры', fc: 'на заклёпки', hpl: 'на заклёпки', cas: 'навешена на крючки' }[kind]}, шов 8–10 мм открытый`);
      });
    } else if (L === 'eps') {
      this._fit(P, 'eps', null, () => {
        this._save(F, { eps: [...(rec().eps || []), P.slot], bare: false }, 'facade-eps');
        app.ui.toast(`Лист ППС ${P.size[0]} × ${P.size[1]} мм на клей${P.cut ? ' — подрезан по месту' : ''}, 5 дюбелей-грибков`);
      });
    } else {
      const key = app.settings.facPanel || 'stone:sandstone';
      this._fit(P, 'pan', key, () => {
        this._save(F, { pan: [...(rec().pan || []), [...P.slot, key]] }, 'facade-panel');
        app.ui.toast(`${PANELS[key][0]}: панель ${P.size[0]} × ${P.size[1]} мм${P.cut ? ' — подрезана по месту' : ''}`);
      });
    }
  }

  // ---- fitting (fitJob.js): the piece put up as on site, then saved ----
  // a board of insulation: glue round its edge and in dabs on its back, pressed to the wall,
  // then the dowels — a hole drilled through it into the wall, the dowel pushed in, two taps
  // of the hammer; a wool slab: pushed over the brackets, two plate dowels; a panel: set on
  // (onto the rails), screwed at its corners
  _fit(P, L, key, save) {
    const app = this.app, F = P.F, s = P.slot, n = nOf(F);
    const V = (a, y, off) => new THREE.Vector3(...W(F, a, y, off));
    const g = buildFacade(F, { _piece: true, [L]: [key ? [...s, key] : s] }, null);
    const parts = [g], steps = [];
    const pc = cutPiece(F, s, L === 'eps' ? OFF.eps : L === 'mw' ? OFF.mw : L === 'vp' ? OFF.vent : OFF.pan);
    if (L === 'eps') {
      // (the glue on its back: a strip 40 in from the edge, three dabs in the middle)
      // (XPS: stuck all over, combed — the realist 380)
      if (isXps(F, s)) for (const r of glueBack(F, s)) {
        const gm = new THREE.Mesh(new THREE.BoxGeometry(r[2] - r[0], r[3] - r[1], MM(6)), _glueMat || (_glueMat = new THREE.MeshStandardMaterial({ color: 0x9a9b96, roughness: 0.8 })));
        gm.position.copy(V((r[0] + r[2]) / 2, (r[1] + r[3]) / 2, MM(3))); gm.lookAt(gm.position.clone().add(n)); g.add(gm);
      }
      for (const r of isXps(F, s) ? [] : pc) {
        const i = MM(50), st = MM(150);
        for (let a = r[0] + i; a <= r[2] - i + 1e-6; a += st) for (const y of [r[1] + i, r[3] - i]) { const b = at(part('blob'), V(a, y, MM(1)), n); b.userData.obj.visible = true; b.userData.obj.scale.set(0.7, 0.7, 1.2); g.add(b); }
        for (let y = r[1] + i + st; y < r[3] - i - 1e-6; y += st) for (const a of [r[0] + i, r[2] - i]) { const b = at(part('blob'), V(a, y, MM(1)), n); b.userData.obj.visible = true; b.userData.obj.scale.set(0.7, 0.7, 1.2); g.add(b); }
        for (const f of [0.3, 0.5, 0.7]) { const b = at(part('blob'), V(r[0] + (r[2] - r[0]) * f, (r[1] + r[3]) / 2, MM(1)), n); b.userData.obj.visible = true; b.userData.obj.scale.set(1.6, 1.6, 1.5); g.add(b); }
      }
      steps.push(bring(g, n.clone().multiplyScalar(MM(350)), 0.55), [0.18, (u) => g.position.copy(n).multiplyScalar(-MM(4) * Math.sin(u * Math.PI))], wait(0.1));
      for (const [a, y] of epsDowels(F, s)) {
        const p = V(a, y, OFF.eps), d = at(part('dowel'), p, n), o = d.userData.obj;
        parts.push(d);
        steps.push(drill(app, p, n, 0.32, 160), [0.1, (u) => { o.visible = true; o.position.z = MM(80) * (1 - u) + MM(4) * u; }], hammer(app, p.clone().addScaledVector(n, MM(4)), n, 2, 0.14, (k) => { o.position.z = k >= 2 ? 0 : MM(2); }));
      }
    } else if (L === 'mw') {
      steps.push(bring(g, n.clone().multiplyScalar(MM(300)), 0.5), wait(0.1));
      for (const [a, y] of woolDowels(F, s)) {
        const p = V(a, y, OFF.mw), d = at(part('plate'), p, n), o = d.userData.obj;
        parts.push(d);
        steps.push(drill(app, p, n, 0.36, 170), [0.1, (u) => { o.visible = true; o.position.z = MM(80) * (1 - u) + MM(3) * u; }], hammer(app, p.clone().addScaledVector(n, MM(3)), n, 2, 0.14, (k) => { o.position.z = k >= 2 ? 0 : MM(1.5); }));
      }
    } else {
      // (a panel: brought on, then the screwdriver at its corners — on the clamps / the rivets)
      steps.push(bring(g, n.clone().multiplyScalar(MM(220)), 0.5), wait(0.08));
      const off = L === 'vp' ? OFF.vent : OFF.pan;
      for (const r of pc.slice(0, 1)) for (const [a, y] of [[r[0] + MM(40), r[1] + MM(40)], [r[2] - MM(40), r[1] + MM(40)], [r[2] - MM(40), r[3] - MM(40)], [r[0] + MM(40), r[3] - MM(40)]]) steps.push(drive(app, V(a, y, off), n, null, 0.28));
    }
    new FitJob(app, { steps, parts, commit: save });
  }
  // the brackets: one by hand — two holes, the anchor dowels driven, the level against it;
  // a row of them along the finger's way — each quickly (a hole, an anchor)
  _fitBrackets(F, pts, save) {
    const app = this.app, n = nOf(F), V = (a, y, off) => new THREE.Vector3(...W(F, a, y, off));
    const parts = [], steps = [], one = pts.length === 1, k = one ? 1 : Math.min(1, 3.5 / (pts.length * 0.42));
    for (const [a, y] of pts) {
      const g = buildFacade(F, { _piece: true, br: [[a, y]] }, null);
      g.visible = false; parts.push(g);
      steps.push(bring(g, n.clone().multiplyScalar(MM(150)), (one ? 0.35 : 0.12) * k));
      for (const dy of one ? [MM(-35), MM(35)] : [0]) {
        const p = V(a, y + dy, MM(4)), an = at(part('anchor'), p, n);
        parts.push(an);
        steps.push(drill(app, p, n, (one ? 0.35 : 0.18) * k, 70), drive(app, p, n, an.userData.obj, (one ? 0.3 : 0.12) * k));
      }
      if (one) steps.push([0.45, (u) => app.handTools.set('level', V(a + MM(30), y, MM(80)), n, null, 0)]);
    }
    new FitJob(app, { steps, parts, commit: save });
  }
  status(carry) {
    const L = this.layer;
    if (carry) {
      const P = this.place, nm = L === 'eps' ? 'Лист' : L === 'mw' ? 'Плита' : 'Панель';
      if (!P) return `Поднесите ${L === 'eps' ? 'лист утеплителя' : L === 'mw' ? 'плиту минваты' : 'панель'} к наружной стороне стены`;
      if (P.why) return 'Красный — ' + P.why;
      return `${nm} ${P.size[0]} × ${P.size[1]} мм${P.cut ? ' — подрежется по месту' : ''} — отпустите`;
    }
    return {
      eps: 'Утеплитель ППС 1000 × 500 × 100: тяните лист из лотка на стену — ложится на клей вразбежку, у проёмов и углов подрезается, 5 грибков',
      glue: 'Клей: ведите шпателем по утеплителю — базовый слой 3 мм',
      mesh: 'Сетка: проведите пальцем вдоль стены (сверху вниз) — рулон 1 м раскатается по свежему клею, нахлёст 100 мм',
      emb: 'Вдавить сетку: ведите шпателем по сетке — она утопает в клею и приглаживается',
      pl: 'Штукатурка: выберите фактуру и цвет, ведите шпателем по базовому слою',
      fl: 'Затирка: ведите тёркой по свежей штукатурке — вверх-вниз или вдоль; проявится фактура',
      pan: 'Панели 1000 × 500: выберите вид и тяните из лотка на утеплитель — у проёмов и углов подрежутся',
      br: 'Кронштейны: ведите пальцем по стене — встанут на линиях направляющих (через 600 мм), по высоте через 800, на анкер-дюбели с паронитовой прокладкой',
      mw: 'Минвата 1000 × 600 × 100: тяните плиту из лотка между кронштейнами — вразбежку, 2 тарельчатых дюбеля',
      mb: 'Мембрана: проведите пальцем вдоль стены — рулон 1,5 м натянется по минвате, нахлёст 100 мм',
      rl: 'Направляющие: ведите пальцем вверх-вниз по линии кронштейнов — профиль встанет на них (минимум на два)',
      vp: 'Панели вентфасада: выберите материал и тяните из лотка на направляющие — открытые швы, у проёмов подрежутся',
    }[L];
  }
  // «Удалить» on the facade: what is on top under the finger comes off — the panel there, the
  // coat round the finger, the strip of mesh there, the board there
  remove(id, e) {
    const app = this.app, r = app.objects.get(id);
    if (!r) return;
    const F = this.faces().find((f) => recOf([r], f));
    const h = F && this._hit(e, OFF.fin, F) || (F && this._hit(e, OFF.eps, F));
    if (!F || !h) { app.ui.toast('Коснитесь того, что снять, на стене'); return; }
    const { a, y } = h, R = MM(250), save = (patch, nm) => {
      const rec = { ...r, ...patch }; delete rec.id;
      const empty = !rec.eps?.length && !rec.pan?.length && !rec.mesh?.length && !rec.br?.length && !rec.mw?.length && !rec.mb?.length && !rec.rl?.length && !rec.vp?.length && !cellsOf(rec.glue).size && !cellsOf(rec.emb).size && !Object.values(rec.pl || {}).some((x) => x?.length);
      app.sfx?.seq?.(['debris']); app.journal.act('facade-remove', {}, app.clock, () => { if (empty) app.objects.remove(id); else app.objects.update(id, rec); });
      app.ui.toast(`Сняли ${nm}`);
    };
    const near = (set) => { const out = new Set(); for (const k of set) { const [i, j] = cij(k); if (Math.hypot((i + 0.5) * CELL - a, (j + 0.5) * CELL - y) < R) out.add(k); } return out; };
    const without = (runs) => { const s = cellsOf(runs), cut = near(s); return cut.size ? runsOf(new Set([...s].filter((k) => !cut.has(k)))) : null; };
    // the ventilated facade, from the top: the panel, the rail, the membrane, the wool, the bracket
    const vi = (r.vp || []).findIndex((p) => inR(p, a, y));
    if (vi >= 0) { save({ vp: r.vp.filter((_, k) => k !== vi) }, 'панель'); return; }
    const ri = (r.rl || []).findIndex(([ra, y0, y1]) => Math.abs(ra - a) < MM(120) && y >= y0 && y <= y1);
    if (ri >= 0 && !(r.vp || []).length) { save({ rl: r.rl.filter((_, k) => k !== ri) }, 'направляющую'); return; }
    const bi2 = (r.mb || []).findIndex((m) => inR(m, a, y));
    if (bi2 >= 0 && !(r.rl || []).length) { save({ mb: r.mb.filter((_, k) => k !== bi2) }, 'полосу мембраны'); return; }
    const wi = (r.mw || []).findIndex((s) => inR(s, a, y));
    if (wi >= 0) { save({ mw: r.mw.filter((_, k) => k !== wi) }, 'плиту минваты'); return; }
    const bri = (r.br || []).findIndex(([ba, by]) => Math.hypot(ba - a, by - y) < R);
    if (bri >= 0 && !(r.rl || []).some(([ra]) => Math.abs(ra - r.br[bri][0]) < MM(5))) { save({ br: r.br.filter((_, k) => k !== bri) }, 'кронштейн'); return; }
    // the panel
    const pi = (r.pan || []).findIndex((p) => inR(p, a, y));
    if (pi >= 0) { save({ pan: r.pan.filter((_, k) => k !== pi) }, 'панель'); return; }
    // the plaster (with its float marks)
    for (const [k, runs] of Object.entries(r.pl || {})) {
      const left = without(runs);
      if (left) { const fl = { v: without(r.fl?.v) || r.fl?.v || [], h: without(r.fl?.h) || r.fl?.h || [] }; save({ pl: { ...r.pl, [k]: left }, fl }, 'штукатурку'); return; }
    }
    const emb = without(r.emb); if (emb) { save({ emb }, 'базовый слой'); return; }
    const mi = (r.mesh || []).findIndex((m) => inR(m, a, y));
    if (mi >= 0) { save({ mesh: r.mesh.filter((_, k) => k !== mi) }, 'полосу сетки'); return; }
    const glue = without(r.glue); if (glue) { save({ glue }, 'клей'); return; }
    const ei = (r.eps || []).findIndex((s) => inR(s, a, y));
    if (ei >= 0) { save({ eps: r.eps.filter((_, k) => k !== ei) }, 'лист утеплителя'); return; }
    app.ui.toast('Здесь на стене ничего нет');
  }
}
