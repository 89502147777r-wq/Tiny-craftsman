import * as THREE from 'three';
import { mulberry32 } from '../core/rand.js';
import { variant } from './assets.js';
import { materialTint } from './soilColor.js';
import { MODEL_SCALE } from '../config.js';
import { mortarPhoto } from './terrainMaterial.js';

// (the world is in model units — 1 : 10,47: real gravity in them; 9,81 here made crumbs fall ten times too fast — a frame
// or two each, seen as clods hanging still between the bucket and the ground)
const G = -9.81 / MODEL_SCALE, SLOW = 1 / Math.sqrt(MODEL_SCALE);

// Falling soil crumbs. Each crumb carries a share of soil volume and hands it
// to the heightfield where it lands, so a dumped scoop builds a real pile.
// A fraction of the crumbs stays on top of the pile as visible clods.
export class SoilParticles {
  constructor(tex, terrain, max = 1400) {
    this.terrain = terrain;
    this.max = max;
    this.rnd = mulberry32(99);
    const geo = new THREE.IcosahedronGeometry(1, 1);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const k = 0.75 + 0.5 * hash3(p.getX(i), p.getY(i), p.getZ(i));
      p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.8, p.getZ(i) * k);
    }
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ map: variant(tex.wall.diff, 0.15, 0.15), roughness: 1, color: 0xffffff });
    this._col = new THREE.Color();
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.items = [];

    // clods resting on the ground
    this.clodMax = 4000;
    this.clods = new THREE.InstancedMesh(geo, mat, this.clodMax);
    this.clods.castShadow = true; this.clods.receiveShadow = true;
    this.clods.frustumCulled = false;
    this.clods.count = 0;
    this.clodList = []; this.clodGrit = 0;
    // (bits of their own colour — concrete crumbs: a plain grey stone material, not the soil photo the clods are drawn with)
    this.grit = new THREE.InstancedMesh(geo, mortarPhoto(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, envMapIntensity: 0.3 }), { tile: 0.5, k: 0.8, tint: 0.2 }), 1500);
    this.grit.castShadow = true; this.grit.receiveShadow = true; this.grit.frustumCulled = false; this.grit.count = 0;
    // (its instance colours made now: made after its first draw, the shader had none — every bit came out white: clods of sand in a truck, 2026-12-09)
    for (const M of [this.mesh, this.clods, this.grit]) if (!M.instanceColor) M.setColorAt(0, new THREE.Color(1, 1, 1));
    this._seenVersion = -1;
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._s = new THREE.Vector3(); this._e = new THREE.Euler();
  }

  get busy() { return this.items.length > 0; }

  // (real: vel is a real speed (m/s in model units, R()); else it was set for the old 10× gravity — scaled by 1/√k, its
  // drag and life with it: the same path in space as it was tuned, gone through at the real pace)
  // (col: its own colour (linear RGB, may exceed 1 — the crumbs' texture is the soil's photo) — a crumb of concrete is concrete-grey)
  emit(pos, vel, vol, size, keep = 0.25, depth = 0, mat = 0, real = false, col = null) {
    if (this.items.length >= this.max) { if (!this.tryCatch(pos, vol, mat, true)) this.terrain.deposit(pos.x, pos.z, vol, 0.002, depth, mat); return; }
    const r = this.rnd;
    this.items.push({
      p: pos.clone(), v: real ? vel.clone() : vel.clone().multiplyScalar(SLOW), drag: real ? 0.1 : 0.6 * SLOW, life: real ? 3 : 3 / SLOW, vol, size: size * (0.6 + r() * 0.8),
      rot: new THREE.Euler(r() * 6, r() * 6, r() * 6), spin: (r() - 0.5) * 30, keep: r() < keep, age: 0, depth, mat, col,
    });
  }

  // a grain of concrete off a break: only seen — the crumbs' volume is laid by who made them; it falls onto what is under it — a piece of the slab
  // (`onto`: lumps.js) or the ground — and lies there; a piece taken away, it drops to the ground
  // (of: the slab broken — it back again, undone: none of them left)
  grain(pos, vel, size, col, mat = 0, of = null) {
    if (this.items.length >= this.max) return; const r = this.rnd;
    this.items.push({ p: pos.clone(), v: vel.clone(), drag: 0.1, life: 3, vol: 0, size, rot: new THREE.Euler(r() * 6, r() * 6, r() * 6), spin: (r() - 0.5) * 30, keep: true, age: 0, depth: 0, mat, col, of, grain: true, sc: [0.75 + r() * 0.5, 0.65 + r() * 0.4, 0.75 + r() * 0.5] });
  }
  _seat(it, x, z) {
    if (it.of != null && this.onto?.has(it.of)) return;
    const t = this.terrain, step = 0.0014; let h = null, g = 0;
    // (on a face too steep to lie on: down it, a grain at a time)
    for (let k = 0; k < 8; k++) { h = this.onto?.hit(x, z); g = t.heightAt(x, z); if (h && h.p.y < g) h = null; if (!h || h.n.y > 0.6) break; const l = Math.hypot(h.n.x, h.n.z) || 1; x += h.n.x / l * step; z += h.n.z / l * step; }
    if (h && h.n.y <= 0.6) return;   // (nowhere to lie: fell into the crack)
    if (!t.inside(x, z)) return;
    if (this.clodList.length >= this.clodMax) return;
    const c = { x, z, size: it.size, rot: it.rot.clone(), sink: h ? -0.2 + this.rnd() * 0.15 : this.rnd() * 0.2, depth: 0, mat: it.mat, col: it.col, sc: it.sc, of: it.of, grain: true }; const m = h && this.onto.mesh(h.id);
    if (m) { c.on = h.id; c.l = m.worldToLocal(h.p.clone()); c.y = h.p.y; } else { c.g = g; c.lay = t.loose[t.index(x, z)]; }
    // (the oldest grains give way: a set number of them drawn)
    let n = 0; for (const q of this.clodList) if (q.col) n++; if (n >= 1300) this.clodList.splice(this.clodList.findIndex((q) => q.col), 1);
    this.clodList.push(c); this._seenVersion = -1;
  }

  // something that catches crumbs before they reach the ground (the truck's body: `catcher(p, vol, mat, force)` → true
  // when it took it; force: anywhere over it — landed at once)
  tryCatch(p, vol, mat, force = false) { return !!this.catcher?.(p, vol, mat, force); }

  // Land everything immediately (used before committing an action).
  flush() {
    for (const it of this.items) if (!this.tryCatch(it.p, it.vol, it.mat || 0, true)) this._land(it, it.p.x, it.p.z);
    this.items.length = 0;
    this.mesh.count = 0;
  }

  _land(it, x, z) {
    if (it.grain) { this._seat(it, x, z); return; }
    this.terrain.deposit(x, z, it.vol, Math.max(0.0012, it.size * 1.2), it.depth || 0, it.mat || 0);
    // soil clods and crushed stones stay visible on top (sand does not)
    if (it.keep && it.mat !== 1 && this.terrain.inside(x, z) && this.clodList.length < this.clodMax) {
      // (a clod does not stay where it fell on a heap's side: it rolls down till the ground is gentle)
      const t = this.terrain, d = Math.max(t.cell, it.size);
      for (let k = 0; k < 40; k++) {
        const gx = (t.heightAt(x + d, z) - t.heightAt(x - d, z)) / (2 * d), gz = (t.heightAt(x, z + d) - t.heightAt(x, z - d)) / (2 * d), gl = Math.hypot(gx, gz);
        if (gl < 0.45) break;
        x = t.clampX(x - gx / gl * d); z = t.clampZ(z - gz / gl * d);
      }
      this.clodList.push({ x, z, size: it.size, rot: it.rot.clone(), sink: 0.35 + this.rnd() * 0.35, depth: it.depth || 0, mat: it.mat || 0, col: it.col });
      this._seenVersion = -1;
    }
  }

  update(dt) {
    const t = this.terrain;
    const items = this.items;
    let w = 0;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      it.age += dt;
      it.v.y += G * dt;
      it.v.multiplyScalar(1 - it.drag * dt);
      it.p.addScaledVector(it.v, dt);
      it.rot.x += it.spin * dt; it.rot.z += it.spin * 0.7 * dt;
      if (this.catcher && this.catcher(it.p, it.vol, it.mat || 0, false)) continue;
      const inside = t.inside(it.p.x, it.p.z);
      // (a grain: the piece of concrete under it, looked up once it is coming down)
      if (it.grain && it.v.y < 0 && it.floor == null) { const s = Math.max(0, it.p.y - t.heightAt(it.p.x, it.p.z)) * 0.5, k = Math.sqrt(2 * s / -G); it.floor = this.onto?.hit(it.p.x + it.v.x * k, it.p.z + it.v.z * k)?.p.y ?? -1e9; }
      const ground = Math.max(inside ? t.heightAt(it.p.x, it.p.z) : 0, it.floor ?? -1e9);
      if (it.p.y - it.size * 0.5 <= ground || it.age > it.life) {
        const cx = t.clampX(it.p.x), cz = t.clampZ(it.p.z);
        this._land(it, cx, cz);
        continue;
      }
      items[w++] = it;
    }
    items.length = w;
    const m = this._m, q = this._q, s = this._s;
    if (this._pose) for (const [id, k] of this._pose) if (k !== this._sig(id)) { this._seenVersion = -1; break; }   // (a piece with grains on it moved)
    if (t.version !== this._seenVersion) this._refreshClods();   // (first: the flying bits go after the resting ones in the grit mesh)
    let nm = 0, ng = 0; const G0 = this.grit;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      q.setFromEuler(it.rot);
      s.setScalar(it.size); if (it.sc) s.set(it.size * it.sc[0], it.size * it.sc[1], it.size * it.sc[2]);
      if (it.col) { if (this.clodGrit + ng < 1500) { G0.setMatrixAt(this.clodGrit + ng, m.compose(it.p, q, s)); G0.setColorAt(this.clodGrit + ng, this._col.setRGB(...it.col)); ng++; } continue; }
      this.mesh.setMatrixAt(nm, m.compose(it.p, q, s));
      this.mesh.setColorAt(nm, materialTint(it.mat, it.depth || 0, this._col)); nm++;
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.mesh.count = nm;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (ng || this._ngPrev) { G0.count = Math.min(1500, this.clodGrit + ng); G0.instanceMatrix.needsUpdate = true; if (G0.instanceColor) G0.instanceColor.needsUpdate = true; }
    this._ngPrev = ng;
  }

  // what rolled off the delivered heaps (materialTool.js, records 'strew'), the newest first, 400 at most: a stone stays while the ground under it is as it was
  // and its heap is still near; a lump — while the heap is under it
  _strews(ng) {
    const t = this.terrain, L = this.strews?.() || [], m = this._m, q = this._q, s = this._s, p = (this._sp ||= new THREE.Vector3()), M = 1 / MODEL_SCALE, h = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); }; let left = 400; this.strewn = 0;
    for (let k = L.length - 1; k >= 0 && left > 0; k--) {
      const r = L[k];
      for (let j = 0; j < r.pts.length && left > 0 && ng < 1480; j++) {
        const [x, z, d, on, g] = r.pts[j], i = t.index(x, z), y = t.heightAt(x, z); if (t.conc[i] > 1e-6 || t.top[i] > 1e-6) continue;
        if (on) { if (t.loose[i] < 0.04 * M || t.topMat(i) !== r.mat) continue; }
        else { if (Math.abs(y - g) > 0.012 * M) continue; let near = false; for (let e = 0; e < 16 && !near; e++) { const a = e * 0.7854, c = e < 8 ? 0.35 : 0.8, X = x + Math.cos(a) * c * M, Z = z + Math.sin(a) * c * M; if (!t.inside(X, Z)) continue; const n = t.index(X, Z); near = t.loose[n] > 0.02 * M && t.topMat(n) === r.mat; } if (!near) continue; }
        const a = h(j, k + 1), b = h(j + 7, 3), c = h(j, 11), f = d * 0.0005 * M; p.set(x, y + f * (on ? -0.1 + 0.3 * a : 0.45), z); q.setFromEuler(this._e.set(a * 6.28, b * 6.28, c * 6.28)); s.set(f * (0.85 + 0.35 * a), f * (0.7 + 0.4 * b), f * (0.85 + 0.35 * c));
        const v = 0.85 + 0.3 * b; this.grit.setMatrixAt(ng, m.compose(p, q, s)); this.grit.setColorAt(ng, r.mat === 4 ? this._col.setRGB(0.036 * v, 0.031 * v, 0.026 * v) : r.mat === 0 ? this._col.setRGB(0.2 * v, 0.14 * v, 0.09 * v) : this._col.setRGB(0.17 * v, 0.17 * v, 0.175 * v)); ng++; left--; this.strewn++;
      }
    }
    return ng;
  }

  // Clods ride on the surface; they vanish when their loose soil is dug away.
  _sig(id) { const m = this.onto?.mesh(id); return m ? m.position.x.toFixed(5) + m.position.y.toFixed(5) + m.position.z.toFixed(5) + m.quaternion.x.toFixed(3) + m.quaternion.z.toFixed(3) : ''; }
  _refreshClods() {
    const t = this.terrain, pose = new Map(), lim = 0.06 / MODEL_SCALE;
    this._seenVersion = t.version;
    const m = this._m, q = this._q, s = this._s, p = new THREE.Vector3();
    let w = 0;
    for (const c of this.clodList) {
      const i = t.index(c.x, c.z);
      if (c.grain) {
        if (c.of != null && this.onto?.has(c.of)) continue;
        let m = c.on != null ? this.onto.mesh(c.on) : null; if (m) { m.updateMatrixWorld(); const q = m.localToWorld(c.l.clone()); if (Math.abs(q.y - c.y) < lim && Math.hypot(q.x - c.x, q.z - c.z) < lim) { c.x = q.x; c.z = q.z; c.top = q.y; } else m = null; }
        // (its piece gone — carried off or broken again: onto what is there now, or the ground)
        if (!m && c.on != null) { const h = this.onto.hit(c.x, c.z); if (h && h.p.y > t.heightAt(c.x, c.z) && h.p.y < c.y + lim) { c.on = h.id; m = this.onto.mesh(h.id); c.l = m.worldToLocal(h.p.clone()); c.top = c.y = h.p.y; } else { c.on = null; c.g = t.heightAt(c.x, c.z); c.lay = t.loose[i]; c.sink = 0.1; } }
        if (m) { if (!pose.has(c.on)) pose.set(c.on, this._sig(c.on)); }
        else { const g = t.heightAt(c.x, c.z); if (c.g - g > Math.max(0.003 / MODEL_SCALE, c.lay / 2) || g - c.g > lim / 2 ||   /* (swept up; buried) */ t.conc[i] > 1e-6 || t.top[i] > 0) continue; c.top = g; }
        this.clodList[w++] = c; continue;
      }
      if (t.loose[i] < 0.0006) continue;
      if (t.conc[i] > 1e-6 || t.top[i] > 0) continue;
      // (a layer of something else laid over: buried — the owner saw soil clods left on the trench's gravel bed)
      { const m = t.topMat(i), cm = c.mat || 0; if (m !== cm && !(cm >= 2 && cm <= 3 && m >= 2 && m <= 3)) continue; }   // (under concrete or a cover: buried — they rode up on the strip's top in the owner's film)
      this.clodList[w++] = c;
    }
    this.clodList.length = w; this._pose = pose.size ? pose : null;
    let nc = 0, ng = 0;
    for (let i = 0; i < w; i++) {
      const c = this.clodList[i];
      p.set(c.x, (c.grain ? c.top : t.heightAt(c.x, c.z)) + c.size * (0.5 - c.sink), c.z);
      q.setFromEuler(c.rot);
      s.setScalar(c.size); if (c.sc) s.set(c.size * c.sc[0], c.size * c.sc[1], c.size * c.sc[2]);
      if (c.col) { if (ng < 1400) { this.grit.setMatrixAt(ng, m.compose(p, q, s)); this.grit.setColorAt(ng, this._col.setRGB(...c.col)); ng++; } continue; }
      this.clods.setMatrixAt(nc, m.compose(p, q, s));
      this.clods.setColorAt(nc, materialTint(c.mat, c.depth || 0, this._col)); nc++;
    }
    ng = this._strews(ng);
    if (this.clods.instanceColor) this.clods.instanceColor.needsUpdate = true;
    this.clodGrit = ng; this.grit.count = ng; this.grit.instanceMatrix.needsUpdate = true; if (this.grit.instanceColor) this.grit.instanceColor.needsUpdate = true;
    this.clods.count = nc;
    this.clods.instanceMatrix.needsUpdate = true;
  }

  // the clods in a box taken away (a pit's bottom cleaned by hand before its bed: the owner — no clods left in a trench)
  clearIn(x0, z0, x1, z1) {
    const n = this.clodList.length;
    this.clodList = this.clodList.filter((c) => !(c.x >= x0 && c.x <= x1 && c.z >= z0 && c.z <= z1));
    if (this.clodList.length !== n) this._refreshClods();
  }
  // the rake drags the clods under its head along and breaks them up
  rakeClods(cx, cz, dx, dz, hw, band, ahead, minSize) {
    let w = 0, hit = false;
    for (const c of this.clodList) {
      const rx = c.x - cx, rz = c.z - cz, u = rx * dx + rz * dz, v = rx * -dz + rz * dx;
      if (u >= -band - c.size && u <= c.size && Math.abs(v) <= hw) {
        hit = true;
        c.x += dx * ahead * 0.5; c.z += dz * ahead * 0.5;
        if (!c.mat) c.size *= 0.86;   // clods break up, stones do not
        c.rot.x += 0.7; c.rot.z += 0.4;
        if (c.size < minSize) continue;
      }
      this.clodList[w++] = c;
    }
    this.clodList.length = w;
    if (hit) this._seenVersion = -1;
  }

  clearClods() { this.clodList.length = 0; this._seenVersion = -1; }
}

function hash3(x, y, z) {
  const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
  return s - Math.floor(s);
}
