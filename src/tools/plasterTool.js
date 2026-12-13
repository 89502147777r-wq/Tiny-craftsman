import * as THREE from 'three';
import { MODEL_SCALE } from '../config.js';
import { plasterPlanes, samePlane } from '../world/plaster.js';
import { LANG } from '../i18n/i18n.js';

// «Фасад» → «Штукатурка по кладке» (world/plaster.js): a touch on any open face of the masonry — outside, inside, a wall's end, a slab's
// edge — plasters that whole plane, laid in working strips from the touch; «Вся кладка» — every face at once; «Снять касанием» — off.
const S = 1 / 1000 / MODEL_SCALE, MM = (v) => v * S;
const T = (ru, en) => (LANG === 'en' ? en : ru);
const _ray = new THREE.Raycaster();
export class PlasterWork {
  constructor(app) { this.app = app; this.drag = null; }
  get off() { return this.app.settings.plasterMode === 'off'; }
  // the plane under the finger: the nearest one the ray meets from its front, inside its region (±50 mm)
  pick(e) {
    const app = this.app;
    if (!e || e.clientX === undefined) return null;
    _ray.setFromCamera(app.gestures.ndc(e.clientX, e.clientY), app.camera);
    const o = _ray.ray.origin, d = _ray.ray.direction, tol = MM(50);
    let best = null;
    for (const P of plasterPlanes(app)) {
      const nd = d.x * P.n[0] + d.z * P.n[1];
      if (nd > -1e-6) continue;
      const t = (P.d + P.th - (o.x * P.n[0] + o.z * P.n[1])) / nd;
      if (t <= 0 || (best && t >= best.t)) continue;
      const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t, a = x * P.t[0] + z * P.t[1];
      if (!P.bands.some((b) => y >= b.y0 - tol && y <= b.y1 + tol && b.iv.some(([a0, a1]) => a >= a0 - tol && a <= a1 + tol))) continue;
      best = { P, t, a };
    }
    return best;
  }
  down(p, e) {
    const app = this.app, h = this.pick(e);
    if (!h) { app.ui?.toast(T('Коснитесь открытой стены или торца перекрытия', 'Touch an open wall or a slab’s edge')); return true; }
    const O = app.objects, rec = O.all('plaster').find((r) => !r.all && samePlane(h.P, r)), all = O.all('plaster').find((r) => r.all);
    if (this.off) {
      if (!rec && !all) { app.ui?.toast(T('Здесь нет штукатурки', 'No plaster here')); return true; }
      app.journal.act('plaster-off', {}, app.clock, () => { if (rec) O.remove(rec.id); else { O.remove(all.id); for (const P of plasterPlanes(app)) if (!samePlane(P, h.P) && !O.all('plaster').some((r) => samePlane(P, r))) O.add(this._rec(P, null, all.t)); } });
      app.sfx?.play?.('trowel', { vol: 0.5 });
      return true;
    }
    if (rec || all) { app.ui?.toast(T('Эта стена уже оштукатурена', 'This wall is plastered already')); return true; }
    app.journal.act('plaster', {}, app.clock, () => O.add(this._rec(h.P, h.a, app.clock)));
    this._sound(h.P);
    app.ui?.toast(T(`Штукатурка ${h.P.out ? 'цементно-известковая' : 'гипсовая'} ${Math.round(h.P.th / S)} мм — захватками снизу вверх, правилом в одну плоскость`, `${h.P.out ? 'Cement-lime' : 'Gypsum'} plaster ${Math.round(h.P.th / S)} mm — in strips bottom up, ruled flat`));
    return true;
  }
  move() {}
  up() {}
  _rec(P, a, t) { return { type: 'plaster', nx: +P.n[0].toFixed(6), nz: +P.n[1].toFixed(6), d: +P.d.toFixed(6), ...(a != null ? { a: +a.toFixed(6) } : {}), t: +t.toFixed(2) }; }
  // everything at once
  all() {
    const app = this.app, O = app.objects;
    if (!plasterPlanes(app).length) { app.ui?.toast(T('Нет открытой кладки', 'No open masonry')); return; }
    app.journal.act('plaster-all', {}, app.clock, () => { for (const r of O.all('plaster')) O.remove(r.id); O.add({ type: 'plaster', all: true, t: +app.clock.toFixed(2) }); });
    this._sound();
  }
  // the throws and the rule's scrape, in a burst (≤ 8 a second)
  _sound() { this.app.sfx?.seq?.(Array(8).fill('trowel_tap'), 0.22, { vol: 0.6 }); }
  status() { return this.off ? T('Снять штукатурку: коснитесь стены', 'Take the plaster off: touch a wall') : T('Штукатурка: коснитесь стены — вся её плоскость; изнутри, снаружи, торцы, торцы перекрытий', 'Plaster: touch a wall — all of its plane; inside, outside, ends, slab edges'); }
}
