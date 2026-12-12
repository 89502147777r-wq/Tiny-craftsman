import * as THREE from 'three';
import { MODEL_SCALE } from '../config.js';
import { loadModel } from './machines/models.js';
import { restep } from './stairSteps.js';

// Ready stairs (the «Готовая» tab, the foreman 2026-12-09: put in at the finishing stage, onto the finished floor, fixed to
// it by angles and anchors and at the top to the slab's edge by a steel plate): Sketchfab models, CC BY (CREDITS.md),
// prepared offline (metres; a straight one — its first riser at the origin, up along +x, across z; a spiral one —
// its post at the origin, its top tread toward +x). Fitted to the storey: its height scaled to it, its run to the
// going by 2h + b ≈ 630 (stairTool `_fit`), the width / diameter as made, set on the floor at the foot.
//   risers — its own count; H — its floor-to-floor height (m); going (m); width (m); spiral: the diameter (m)
export const STAIR_MODELS = {
  oak: { name: 'Дубовая на косоурах', en: 'Oak on cut stringers', file: 'stairs/oak', risers: 13, H: 2.69, going: 0.237, width: 0.9,
    fix: 'Косоуры внизу — на уголках с анкерами в пол, вверху — на стальной пластине к кромке плиты, анкеры M12.', fixEn: 'Stringers on angles anchored to the floor, at the top on a steel plate to the slab edge, M12 anchors.' },
  wood: { name: 'Деревянная с балясинами', en: 'Timber with balusters', file: 'stairs/wood', risers: 18, H: 3.0, going: 0.257, width: 1.0,
    fix: 'Косоуры — на анкерах к полу и к кромке плиты, к стене — анкеры через метр; перила на балясинах.', fixEn: 'Stringers anchored to the floor and the slab edge, to the wall every metre; a handrail on balusters.' },
  spiral_steel: { name: 'Винтовая стальная Ø1,6 м', en: 'Steel spiral Ø1.6 m', file: 'stairs/spiral_steel', risers: 15, H: 2.7, spiral: true, D: 1.6,
    fix: 'Центральная стойка — на фланце с 4 анкерами в пол, верхняя площадка — к кромке проёма.', fixEn: 'The post on a flange with 4 anchors to the floor, the top landing to the well’s edge.' },
  spiral_wood: { name: 'Винтовая деревянная Ø1,5 м', en: 'Timber spiral Ø1.5 m', file: 'stairs/spiral_wood', risers: 12, H: 2.44, spiral: true, D: 1.46,
    fix: 'Стойка — на фланце с анкерами, ступени на стойке и по перилам; вверху — к кромке проёма.', fixEn: 'The post on an anchored flange, the treads on it and the rail; at the top to the well’s edge.' },
};
const STEEL = new THREE.MeshStandardMaterial({ color: 0x3c3f42, roughness: 0.55, metalness: 0.5 });
const mm = (v) => v / 1000 / MODEL_SCALE;
export class StairModels {
  constructor(onLoad) { this.ver = 0; this.got = new Map(); this.wait = new Map(); this.onLoad = onLoad; }
  load(key) {
    const M = STAIR_MODELS[key]; if (!M) return Promise.resolve(null);
    if (!this.wait.has(key)) this.wait.set(key, loadModel(M.file).then((g) => { this.got.set(key, g.scene); this.ver++; this.onLoad?.(); return g.scene; }).catch(() => null));
    return this.wait.get(key);
  }
  _fixings(r, M) {
    const G = new THREE.Group(), add = (x, y, z, sx, sy, sz) => { const m = new THREE.Mesh(new THREE.BoxGeometry(mm(sx), mm(sy), mm(sz)), STEEL); m.position.set(mm(x), mm(y), mm(z)); m.castShadow = true; G.add(m); };
    const bolt = (x, y, z) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(mm(11), mm(11), mm(10), 6), STEEL); m.position.set(mm(x), mm(y), mm(z)); G.add(m); };
    if (M.spiral) {
      const f = new THREE.Mesh(new THREE.CylinderGeometry(mm(140), mm(140), mm(10), 24), STEEL); f.position.y = mm(5); f.castShadow = true; G.add(f);
      for (let k = 0; k < 4; k++) { const t = k * Math.PI / 2 + Math.PI / 4; bolt(105 * Math.cos(t), 15, 105 * Math.sin(t)); }
    } else {
      const H = (r.y1 - r.y0) / mm(1), n = r.n, L = (n - 1) * r.g, w = r.w || (M.width || 1) * 1000;
      for (const b of [-(w / 2 - 30), w / 2 - 30]) {
        for (const sg of [-1, 1]) {
          add(150, 4, b + sg * 50, 100, 8, 100); add(150 - 46, 50, b + sg * 50, 8, 100, 100);   // (each side of the stringer)
          bolt(175, 13, b + sg * 50);
        }
      }
      add(L + 4, H - 140, 0, 8, 200, w - 40);
      for (const b of [-0.35, -0.12, 0.12, 0.35]) bolt(L + 9, H - 140, b * w);
    }
    return G;
  }
  // the model fitted to the record (null while it loads); mat: one material for all (a ghost)
  mesh(r, mat = null) {
    const M = STAIR_MODELS[r.model], src = this.got.get(r.model);
    if (!M) return null;
    if (!src) { this.load(r.model); return null; }
    // the height to the storey; the run to the record's going (a straight one), the width / diameter as made
    // (another count of risers: the model re-stepped — its own steps repeated or dropped, not stretched; made once for each count)
    const n = r.n || M.risers;
    let base = src;
    const Dn = M.spiral && r.D && Math.abs(r.D - M.D * 1000) > 5 ? r.D : null;   // (a spiral to its well: laid out again by the radius, not scaled)
    if (n !== M.risers || Dn) { const key = r.model + ':' + n + ':' + (Dn || ''); if (!this.got.has(key)) this.got.set(key, restep(src, M, n, Dn) || src); base = this.got.get(key); }
    const g = base.clone(true), k = (r.y1 - r.y0) * MODEL_SCALE / (M.H * (base === src ? 1 : n / M.risers)), kx = M.spiral ? 1 : (r.g || M.going * 1000) / 1000 / M.going, holder = new THREE.Group(), turn = new THREE.Group();
    const kz = M.spiral || !r.w || !M.width ? 1 : r.w / 1000 / M.width, kd = 1;   // (a spiral's diameter: `restep` lays it out by the radius)   // (its width / a spiral's diameter to the well: the owner, 2026-12-12)
    g.scale.set(kx * kd / MODEL_SCALE, k / MODEL_SCALE, kz * kd / MODEL_SCALE);
    turn.add(g); turn.rotation.y = Math.atan2(-r.dir[1], r.dir[0]); holder.add(turn);
    // its fixings (the realist 391): a straight one — an angle 100 × 100 × 8 with two M12 anchors at each stringer's foot, a steel
    // plate 8 on the well's edge under its top with 4 anchors; a spiral — its post on a flange Ø280 with 4 anchors
    if (!mat) turn.add(this._fixings(r, M));
    holder.position.set(r.x, r.y0, r.z);
    g.traverse((o) => { if (o.isMesh) { o.userData.shared = true; o.castShadow = !mat; o.receiveShadow = true; if (mat) o.material = mat; } });
    return holder;
  }
}
