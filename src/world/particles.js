import * as THREE from 'three';
import { mulberry32 } from '../core/rand.js';
import { variant } from './assets.js';
import { materialTint } from './soilColor.js';
import { MODEL_SCALE } from '../config.js';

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
    this.grit = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, envMapIntensity: 0.3 }), 1500);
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
      const ground = inside ? t.heightAt(it.p.x, it.p.z) : 0;
      if (it.p.y - it.size * 0.5 <= ground || it.age > it.life) {
        const cx = t.clampX(it.p.x), cz = t.clampZ(it.p.z);
        this._land(it, cx, cz);
        continue;
      }
      items[w++] = it;
    }
    items.length = w;
    const m = this._m, q = this._q, s = this._s;
    if (t.version !== this._seenVersion) this._refreshClods();   // (first: the flying bits go after the resting ones in the grit mesh)
    let nm = 0, ng = 0; const G0 = this.grit;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      q.setFromEuler(it.rot);
      s.setScalar(it.size);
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

  // Clods ride on the surface; they vanish when their loose soil is dug away.
  _refreshClods() {
    const t = this.terrain;
    this._seenVersion = t.version;
    const m = this._m, q = this._q, s = this._s, p = new THREE.Vector3();
    let w = 0;
    for (const c of this.clodList) {
      const i = t.index(c.x, c.z);
      if (t.loose[i] < 0.0006) continue;
      if (t.conc[i] > 1e-6 || t.top[i] > 0) continue;
      // (a layer of something else laid over: buried — the owner saw soil clods left on the trench's gravel bed)
      { const m = t.topMat(i), cm = c.mat || 0; if (m !== cm && !(cm >= 2 && cm <= 3 && m >= 2 && m <= 3)) continue; }   // (under concrete or a cover: buried — they rode up on the strip's top in the owner's film)
      this.clodList[w++] = c;
    }
    this.clodList.length = w;
    let nc = 0, ng = 0;
    for (let i = 0; i < w; i++) {
      const c = this.clodList[i];
      p.set(c.x, t.heightAt(c.x, c.z) + c.size * (0.5 - c.sink), c.z);
      q.setFromEuler(c.rot);
      s.setScalar(c.size);
      if (c.col) { if (ng < 1400) { this.grit.setMatrixAt(ng, m.compose(p, q, s)); this.grit.setColorAt(ng, this._col.setRGB(...c.col)); ng++; } continue; }
      this.clods.setMatrixAt(nc, m.compose(p, q, s));
      this.clods.setColorAt(nc, materialTint(c.mat, c.depth || 0, this._col)); nc++;
    }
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
