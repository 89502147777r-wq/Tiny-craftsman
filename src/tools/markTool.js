import { MODEL_SCALE, K, KT } from '../config.js';
import { moveHandle, sizeText, isClosed, joinOn } from '../world/outlines.js';
import { PITS } from '../world/villa.js';

const MM = (v) => v / 1000 / MODEL_SCALE;

// Setting-out editor.
//   edit   – drag the round handles to reshape; tap an outline to select it
//   rect   – drag from corner to corner to lay out a pit
//   trench – touch-drag the first segment, then tap to add more points,
//            «Готово» to finish
export class MarkTool {
  constructor(app) {
    this.app = app;
    this.mode = 'edit';
    this.selected = null;
    this.drag = null;
    this.creating = null;
    this.trench = null;
  }

  setMode(m) {
    if (this.trench) this.finishTrench();
    this.mode = m;
    this.app.ui.refresh();
  }

  select(id) {
    this.selected = id;
    this.app.outlineView.setHandles(this.app.tool === 'mark' && !this.app.film, id);
    this.app.ui.refresh();
  }

  get rec() { return this.selected ? this.app.objects.get(this.selected) : null; }

  down(p) {
    const { app } = this, ov = app.outlineView;
    const snap = (v) => Math.round(v / 0.001) * 0.001; // 1 mm model grid
    if (this.mode === 'edit') {
      const h = ov.pickHandle(p.x, p.z, this.reach());
      if (h) {
        this.select(h.id);
        app.journal.begin('outline-edit', { id: h.id }, app.clock);
        this.drag = h;
        return true;
      }
      const o = ov.pickOutline(p.x, p.z);
      this.select(o ? o.id : null);
      return false; // let a drag on empty ground orbit the camera
    }
    if (this.mode === 'rect') {
      app.journal.begin('outline-add', { kind: 'rect' }, app.clock);
      const x = snap(p.x), z = snap(p.z);
      const rec = app.objects.add({ type: 'outline', kind: 'rect', x0: x, z0: z, x1: x + 0.001, z1: z + 0.001, depth: app.settings.target });
      this.creating = { id: rec.id, ax: x, az: z };
      this.select(rec.id);
      app.sfx?.play?.('tape');
      return true;
    }
    if (this.mode === 'trench') {
      // (the owner, 361: «как сделать, чтобы разметка соединилась»: a tap by the trench's own start closes it round; started at an end
      // of another trench — that one goes on; a tap at the end of another — the two are one; by any corner of one — on that corner)
      let pt = [snap(p.x), snap(p.z)];
      const R = this.reach();
      if (!this.trench) {
        const end = this._endNear(pt, R);
        if (end && !this._built(end.o.id)) {
          app.journal.begin('outline-edit', { id: end.o.id }, app.clock);
          const pts = (end.first ? end.o.pts.slice().reverse() : end.o.pts.slice()).map((q) => q.slice());
          pts.push(pts.at(-1).slice());
          app.objects.update(end.o.id, { pts });
          this.trench = { id: end.o.id };
          this.select(end.o.id);
          app.ui.toast?.('Продолжаю траншею — ведите дальше');
          return true;
        }
        const v = this._cornerNear(pt, R); if (v) pt = v;
        app.journal.begin('outline-add', { kind: 'trench' }, app.clock);
        const rec = app.objects.add({ type: 'outline', kind: 'trench', pts: [pt, [pt[0] + 0.001, pt[1]]], width: MM(app.settings.trenchWidth), depth: Math.round(app.settings.trenchDepth / MODEL_SCALE) });
        this.trench = { id: rec.id };
        this.select(rec.id);
      } else {
        const o = app.objects.get(this.trench.id), last = o.pts.at(-1);
        // back at its own start: closed round
        if (o.pts.length >= 3 && Math.hypot(pt[0] - o.pts[0][0], pt[1] - o.pts[0][1]) < R) {
          app.objects.update(o.id, { pts: [...o.pts, o.pts[0].slice()] });
          this.finishTrench(true);
          app.ui.toast?.('Контур замкнут');
          return true;
        }
        // at an end of another trench (nothing built on it): the two one trench
        const end = this._endNear(pt, R, o.id);
        if (end && !this._built(end.o.id)) {
          const other = (end.first ? end.o.pts : end.o.pts.slice().reverse()).map((q) => q.slice());
          const next = [...o.pts, ...(Math.hypot(other[0][0] - last[0], other[0][1] - last[1]) < 1e-6 ? other.slice(1) : other)];
          app.objects.remove(end.o.id);
          app.objects.update(o.id, { pts: next });
          this.finishTrench(true);
          app.ui.toast?.('Траншеи соединены');
          return true;
        }
        const v = this._cornerNear(pt, R, o.id) || (end ? (end.first ? end.o.pts[0] : end.o.pts.at(-1)).slice() : null);
        app.objects.update(o.id, { pts: [...o.pts, v || this._orth(o.pts, pt)] });
      }
      return true;
    }
    return false;
  }

  move(p) {
    const { app } = this;
    if (this.drag) {
      const o = app.objects.get(this.drag.id);
      if (o) app.objects.update(o.id, moveHandle(o, this.drag.i, p.x, p.z));
      app.ui.showMeasure(sizeText(app.objects.get(this.drag.id), MODEL_SCALE));
    } else if (this.creating) {
      const c = this.creating;
      const x = Math.round(p.x / 0.001) * 0.001, z = Math.round(p.z / 0.001) * 0.001;
      app.objects.update(c.id, { x0: Math.min(c.ax, x), x1: Math.max(c.ax, x) + 1e-4, z0: Math.min(c.az, z), z1: Math.max(c.az, z) + 1e-4 });
      app.ui.showMeasure(sizeText(app.objects.get(c.id), MODEL_SCALE));
    } else if (this.trench) {
      const o = app.objects.get(this.trench.id);
      const pts = o.pts.slice();
      pts[pts.length - 1] = this._orth(pts.slice(0, -1), [p.x, p.z]);
      app.objects.update(o.id, { pts });
      app.ui.showMeasure(sizeText(app.objects.get(o.id), MODEL_SCALE));
    }
  }

  up() {
    const { app } = this;
    app.ui.hideMeasure();
    if (this.drag) { this.drag = null; app.journal.commit(app.clock); }
    else if (this.creating) {
      const o = app.objects.get(this.creating.id);
      this.creating = null;
      if (o && o.x1 - o.x0 > 0.012 * KT && o.z1 - o.z0 > 0.012 * KT) { app.journal.commit(app.clock); app.sfx?.play?.('stake'); }
      else { app.journal.cancel(); this.select(null); }
    }
    app.ui.refresh();
  }

  interrupt() { if (this.drag || this.creating) this.up(); }

  // an end (first or last point) of an open trench within r of pt, not `skip`'s
  _endNear(pt, r, skip) {
    let best = null, bd = r;
    for (const o of this.app.objects.all('outline')) {
      if (o.kind !== 'trench' || o.id === skip || isClosed(o) || !o.pts?.length) continue;
      for (const [q, first] of [[o.pts[0], true], [o.pts.at(-1), false]]) { const d = Math.hypot(q[0] - pt[0], q[1] - pt[1]); if (d < bd) { bd = d; best = { o, first }; } }
    }
    return best;
  }
  // a corner of any other trench within r: the point on it
  _cornerNear(pt, r, skip) {
    let best = null, bd = r;
    for (const o of this.app.objects.all('outline')) {
      if (o.kind !== 'trench' || o.id === skip) continue;
      for (const q of o.pts || []) { const d = Math.hypot(q[0] - pt[0], q[1] - pt[1]); if (d < bd) { bd = d; best = q.slice(); } }
    }
    return best;
  }
  // something done on it already (formwork, a cage…): then it is not changed by joining
  _built(id) { return this.app.objects.all().some((r) => r.outlineId === id); }

  finishTrench(keepLast = false) {
    const { app } = this;
    const t = this.trench;
    this.trench = null;
    if (!t) return;
    const o = app.objects.get(t.id);
    // (the point the finger was dragging at the end is a corner only if it went somewhere — keepLast: the tap that closed or joined it)
    const pts = (o?.pts || []).filter((p, i, a) => i === 0 || Math.hypot(p[0] - a[i - 1][0], p[1] - a[i - 1][1]) > 0.004 * K);
    void keepLast;
    if (pts.length >= 2) {
      app.objects.update(t.id, { pts });
      // (brought to the side of another trench, or across it: one foundation with it — else each had its boards across the other's concrete, 440)
      const host = isClosed({ kind: 'trench', pts }) || o.more?.length ? null : app.objects.all('outline').find((q) => q.kind === 'trench' && q.id !== t.id && !this._built(q.id) && joinOn(q, pts, this.reach() * 0.6)), more = host && joinOn(host, pts, this.reach() * 0.6);
      if (more) { app.objects.remove(t.id); app.objects.update(host.id, { more }); this.select(host.id); app.ui.toast?.('Лента примкнула — это один фундамент'); }
      app.journal.commit(app.clock);
    }
    else { app.journal.cancel(); this.select(null); }
    app.ui.refresh();
  }

  // keep trench legs straight: snap to the previous direction ± 90° within 6°
  _orth(pts, pt) {
    if (pts.length < 1) return pt;
    const a = pts[pts.length - 1];
    const dx = pt[0] - a[0], dz = pt[1] - a[1], L = Math.hypot(dx, dz);
    if (L < 1e-4) return pt;
    let base = 0;
    if (pts.length >= 2) { const b = pts[pts.length - 2]; base = Math.atan2(a[1] - b[1], a[0] - b[0]); }
    const ang = Math.atan2(dz, dx), k = base + Math.round((ang - base) / (Math.PI / 2)) * (Math.PI / 2);
    return Math.abs(ang - k) < 0.105 ? [a[0] + Math.cos(k) * L, a[1] + Math.sin(k) * L] : pt;
  }

  reach() { return Math.max(0.008 * KT, this.app.rig.dist * 0.035); }

  deleteSelected() {
    const { app } = this;
    const id = this.selected;
    if (!id) return;
    app.journal.act('outline-delete', { id }, app.clock, () => {
      // formwork and cages that belong to it go too
      for (const r of app.objects.all()) if (r.outlineId === id) app.objects.remove(r.id);
      app.objects.remove(id);
    });
    this.select(null);
  }

  // set out the project's pits (the house's slab, the pool) as outlines — the way the surveyor
  // pegs them out from the drawing; a pit already pegged (an outline over the same place) stays
  setOut() {
    const { app } = this, pv = app.projectView;
    const have = app.objects.all('outline').filter((o) => o.kind === 'rect');
    const todo = PITS.map((pt) => ({ pt, r: pv.pitRect(pt) })).filter(({ r }) => !have.some((o) => Math.abs(o.x0 - r.x0) + Math.abs(o.x1 - r.x1) + Math.abs(o.z0 - r.z0) + Math.abs(o.z1 - r.z1) < 0.02));
    if (!todo.length) { app.ui.toast('Котлованы по проекту уже размечены'); return; }
    app.journal.act('outline-add', { kind: 'project' }, app.clock, () => {
      for (const { r } of todo) app.objects.add({ type: 'outline', kind: 'rect', ...r });
    });
    if (pv.show === 'off') { app.settings.project = 'site'; app.applySettings(); }
    app.ui.toast(todo.map(({ pt }) => `${pt.name}: ${((pt.x1 - pt.x0) / 1000).toFixed(1)} × ${((pt.z1 - pt.z0) / 1000).toFixed(1)} м, −${(pt.depth / 1000).toFixed(2)} м`).join(' · '));
    app.ui.refresh();
  }

  // live slider edits of the selected outline: begin on first input, commit on change
  edit(patch, final) {
    const { app } = this;
    if (!this.selected) return;
    if (!app.journal.pending || app.journal.pending.type !== 'outline-param') app.journal.begin('outline-param', { id: this.selected }, app.clock);
    app.objects.update(this.selected, patch);
    if (final) app.journal.commit(app.clock);
  }
}
