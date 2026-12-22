import * as THREE from 'three';
import { MODEL_SCALE } from '../config.js';
import { toWorld, toFrame, cellAt, plan, beltContains } from '../tools/belt.js';
import { SLAB, isSlab, slabForm, deckOf } from '../tools/slab.js';
import { variant } from './assets.js';
import { stairNums } from './stair.js';
import { STAIR_MODELS } from './stairModels.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// The formwork under a floor slab (slab.js): the deck of film-faced plywood, the timber
// beams (yellow, as the ones on every site), the telescopic steel props — the lower tube
// painted, the upper one galvanised, a plate at each end.
const S = 1 / 1000 / MODEL_SCALE, MM = (v) => v * S;
const _Y = new THREE.Vector3(0, 1, 0);

// a convex polygon [[s, t]…] cut to a rectangle (Sutherland–Hodgman, the four sides)
function clipRect(poly, s0, t0, s1, t1) {
  let out = poly;
  for (const [ax, lim, keepHi] of [[0, s0, true], [0, s1, false], [1, t0, true], [1, t1, false]]) {
    const res = [], inn = (p) => (keepHi ? p[ax] >= lim : p[ax] <= lim);
    for (let i = 0; i < out.length; i++) {
      const P = out[i], Q = out[(i + 1) % out.length], ip = inn(P), iq = inn(Q);
      if (ip) res.push(P);
      if (ip !== iq) { const u = (lim - P[ax]) / (Q[ax] - P[ax]), X = [P[0] + (Q[0] - P[0]) * u, P[1] + (Q[1] - P[1]) * u]; X[ax] = lim; res.push(X); }
    }
    out = res; if (!out.length) break;
  }
  return out;
}

// an H20 timber beam (the owner, 2026-12-12: «можно сделать её текстурно реалистичную»): an I in the unit box (x along, y up 200, z across
// 80) — two flanges 80 × 40 of yellow-lacquered spruce, a web 28 thick between them; the uvs by the metre from the instance's own scale
function h20Geometry() {
  const parts = [[0, 0.4, 0, 1, 0.2, 1], [0, -0.4, 0, 1, 0.2, 1], [0, 0, 0, 1, 0.6, 0.35]].map(([x, y, z, sx, sy, sz]) => new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z));
  return mergeGeometries(parts);
}
function h20Material(tex) {
  // (the realist 2026-12-12: a clear yellow stain over the wood, its grain through it (new ≈ 225/175/35 sRGB, roughness 0,65–0,8); the web
  // a glued three-ply panel of the same yellow, a touch darker, no grain to speak of; the ends 80 mm red, the end grain warm brown; grey
  // splashes of old pours (5–15 %, 10–60 mm), the flanges' arrises worn light, the underside dirtier)
  const mat = new THREE.MeshStandardMaterial({ color: 0xe1af23, roughness: 0.72 });
  const img = tex?.plank?.diff?.image;
  const wood = img ? new THREE.Texture(img) : null;
  if (wood) { wood.wrapS = wood.wrapT = THREE.RepeatWrapping; wood.colorSpace = THREE.SRGBColorSpace; wood.anisotropy = 4; wood.needsUpdate = true; }
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.woodMap = { value: wood };
    sh.vertexShader = 'varying vec2 vWood; varying vec3 vQ; varying vec3 vCross; varying float vAx; varying float vHalf; varying float vEnd; varying float vWeb;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 sc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
      #else
        vec3 sc = vec3(1.0);
      #endif
      vec3 q = position * sc * ${MODEL_SCALE.toFixed(5)};
      vec3 an = abs(normal);
      vQ = q; vCross = vec3(position.y, position.z, normal.y);
      vWood = (an.y > 0.5 ? vec2(q.x, q.z) : an.z > 0.5 ? vec2(q.x, q.y) : vec2(q.z, q.y)) * vec2(0.45, 1.6) + vec2(position.y * 0.37, position.z * 0.21);
      vAx = position.x * sc.x * ${MODEL_SCALE.toFixed(5)}; vHalf = 0.5 * sc.x * ${MODEL_SCALE.toFixed(5)};
      vEnd = an.x > 0.5 ? 1.0 : 0.0;
      vWeb = (an.z > 0.5 && abs(position.z) < 0.3) || (an.y > 0.5 && abs(position.z) < 0.2 && abs(position.y) < 0.35) ? 1.0 : 0.0;`);
    sh.fragmentShader = 'uniform sampler2D woodMap; varying vec2 vWood; varying vec3 vQ; varying vec3 vCross; varying float vAx; varying float vHalf; varying float vEnd; varying float vWeb;\n'
      + 'float h20h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\n'
      + 'float h20n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h20h(i), h20h(i + vec2(1, 0)), f.x), mix(h20h(i + vec2(0, 1)), h20h(i + vec2(1, 1)), f.x), f.y); }\n'
      + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      ${wood ? 'vec3 wc = texture2D(woodMap, vWood).rgb; float lum = dot(wc, vec3(0.299, 0.587, 0.114)); diffuseColor.rgb *= mix(clamp(0.55 + 0.9 * lum, 0.6, 1.25), 1.0, 0.6 * vWeb);' : ''}
      diffuseColor.rgb *= mix(vec3(1.0), vec3(0.92, 0.88, 0.8), vWeb);
      // (the arrises of the flanges worn to the pale wood)
      float ar = max(smoothstep(0.42, 0.5, abs(vCross.y)) * smoothstep(0.38, 0.5, abs(vCross.x)), smoothstep(0.42, 0.5, abs(vCross.y)) * (1.0 - smoothstep(0.26, 0.31, abs(vCross.x))) * step(0.31, abs(vCross.x)) * 0.0);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.48, 0.25), 0.55 * ar * smoothstep(0.35, 0.7, h20n(vQ.xz * 40.0 + vQ.y * 13.0)));
      // (old pours: grey splashes, more on the top and below)
      vec2 sp = vec2(vQ.x + vQ.z * 0.7, vQ.y + vQ.z * 0.3) * 28.0;
      float spl = smoothstep(0.73, 0.8, h20n(sp) * 0.65 + h20n(sp * 2.7) * 0.35) + 0.6 * step(0.5, -vCross.z) * smoothstep(0.62, 0.7, h20n(sp * 1.3));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.29, 0.29, 0.28), clamp(spl, 0.0, 1.0) * (1.0 - vEnd));
      diffuseColor.rgb *= mix(1.0, 0.82, step(0.5, -vCross.z));
      // (the ends: the last 80 mm red, the end grain warm brown)
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.40, 0.022, 0.015), step(vHalf - abs(vAx), 0.08) * (1.0 - vEnd));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.155, 0.045) * (0.85 + 0.3 * h20n(vQ.zy * 120.0)), vEnd);`);
  };
  mat.customProgramCacheKey = () => 'h20b';
  return mat;
}

export class SlabFormView {
  constructor(group, tex) {
    this.group = group;
    this.max = { beams: 600, props: 400 };
    // (the brown film of a shuttering plywood — the owner: «as on a real site»: sheets 1220 × 2440 with their joints, each its own —
    // worn lighter where boots and bars went, the grey of old pours dried on it, nail holes, darker edges; the release oil's sheen in
    // patches. Four sheets in an atlas, each sheet of the deck one of them, turned or not)
    const A = tex ? plyAtlas(tex.ply.diff.image) : null;
    this.deckMat = new THREE.MeshStandardMaterial({ map: A?.map || null, roughnessMap: A?.rough || null, color: A ? 0xffffff : 0xb8714a, roughness: A ? 1 : 0.55 });
    this.atlas = !!A;
    // (the columns' forms keep the plain film photo, by the metre — their uvs are their own)
    this.plyMat = new THREE.MeshStandardMaterial({ map: tex ? variant(tex.ply.diff, 0.2, 0.5) : null, color: 0xb8714a, roughness: 0.55 });
    this.decks = new THREE.Group(); group.add(this.decks);
    const box = new THREE.BoxGeometry(1, 1, 1), cyl = new THREE.CylinderGeometry(1, 1, 1, 12);
    this.beams = new THREE.InstancedMesh(h20Geometry(), h20Material(tex), this.max.beams);
    this.tubeLo = new THREE.InstancedMesh(cyl, new THREE.MeshStandardMaterial({ color: 0xc2401f, roughness: 0.5, metalness: 0.35 }), this.max.props);
    this.tubeHi = new THREE.InstancedMesh(cyl, new THREE.MeshStandardMaterial({ color: 0xa9adb1, roughness: 0.35, metalness: 0.85 }), this.max.props);
    this.plates = new THREE.InstancedMesh(box, new THREE.MeshStandardMaterial({ color: 0x7d8186, roughness: 0.45, metalness: 0.8 }), this.max.props * 7);
    // (each prop's foot on a timber sole 50 × 200 × 600 — on the ground it would sink in; the realist)
    this.soles = new THREE.InstancedMesh(box, new THREE.MeshStandardMaterial({ color: 0x9a7448, roughness: 0.85 }), this.max.props);
    // (a short piece — under 1 m, an overhang's strip: sawn timber 100 × 200, not a yellow H20 cut to stubs — the realist 384)
    this.timber = new THREE.InstancedMesh(box, new THREE.MeshStandardMaterial({ color: 0xb08a5c, roughness: 0.85 }), this.max.beams);
    for (const m of [this.beams, this.tubeLo, this.tubeHi, this.plates, this.soles, this.timber]) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.count = 0; group.add(m); }
    this.owner = { beams: [], tubeLo: [], tubeHi: [], plates: [], soles: [], timber: [] };
    this.stripping = false; this.done = [];
  }

  ownerOf(hit) {
    for (const k of ['beams', 'tubeLo', 'tubeHi', 'plates', 'soles', 'timber']) if (hit.object === this[k]) return this.owner[k][hit.instanceId] ?? null;
    return null;
  }

  // belts: the ring beam records (the slabs among them get a formwork unless stripped);
  // floor(x, z, below): what a prop stands on, under the height `below`.
  // Stripping (b.stripAt — the clock when the crew began; the owner: «one by one, as on site»): the formwork comes out piece by
  // piece from the cantilever's edge back to the walls (a bay of 1,5 m after another — the foreman: never from the wall out), each
  // piece let down and carried to the stack off the slab: the plywood sheets flat on each other, the beams in layers, the props
  // lying in a bundle. now: the clock. this.stripping — a slab is being stripped (drawn every frame); this.done — the slabs whose
  // last piece is on the stack (the caller marks them stripped)
  // reveal ({ id, u }: a film's «going up» — the props from the walls out, then the beams, then the plywood, u of them shown)
  build(belts, floor, now = 0, terrain = null, reveal = null) {
    for (const c of [...this.decks.children]) { c.geometry.dispose(); this.decks.remove(c); }
    const m = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), Sv = new THREE.Vector3();
    let nb = 0, np = 0, nq = 0, nt = 0;
    const own = (this.owner = { beams: [], tubeLo: [], tubeHi: [], plates: [], soles: [], timber: [] });
    this.stripping = false; this.done = [];
    for (const b of belts) {
      if (!isSlab(b) || b.stripped) continue;
      // (a slab still propped under it: this one's props over those — line over line)
      const [cx0, cz0] = toWorld(b, b.ni * b.c / 2, b.nj * b.c / 2), low = belts.filter((q) => isSlab(q) && q !== b && !q.stripped && q.stripAt == null && q.top < b.top - MM(1500) && beltContains(q, cx0, cz0)).sort((p, q) => q.top - p.top)[0];
      // (going up piece by piece, drawn every frame: its layout worked out once — the realist's way of building it, 425, cost 8 ms a frame)
      const kept = reveal && reveal.id === b.id && b.id != null && this._kept?.b === b ? this._kept : null;
      const below = kept ? null : low ? slabForm(low, (x, z) => floor(x, z, low.top - MM(500))).props : null;
      const F = kept ? kept.F : slabForm(b, (x, z) => floor(x, z, b.top - MM(500)), below, (this.boxes?.() || []).filter((q) => Math.abs(q.top - b.top) < MM(60))), yaw = Math.atan2(-b.u[1], b.u[0]), ux = b.u[0], uz = -b.u[1];
      if (reveal && reveal.id === b.id && b.id != null) this._kept = { b, F }; else if (!reveal) this._kept = null;
      // the pieces: plywood sheets 1220 × 2440, beams cut to their stock lengths (2,45 / 3,9 m), the props
      const items = [], SH = [MM(1220), MM(2440)];
      if (F.deckPolys) {
        // (a slab round the plan's steps / with rounded corners: one grid of sheets over the whole deck — each sheet the part of the deck
        // under it (its pieces drawn as one, no joint between them), 1 mm off the next sheet; a curved edge cut smooth — the realist 385)
        const sheets = new Map();
        for (const poly of F.deckPolys) {
          const xs = poly.map((q) => q[0]), ys = poly.map((q) => q[1]);
          for (let gi = Math.floor(Math.min(...xs) / SH[0]); gi * SH[0] < Math.max(...xs) - MM(0.5); gi++) for (let gj = Math.floor(Math.min(...ys) / SH[1]); gj * SH[1] < Math.max(...ys) - MM(0.5); gj++) {
            const S0 = gi * SH[0], T0 = gj * SH[1], g = MM(1), pc = clipRect(poly, S0 + g, T0 + g, S0 + SH[0] - g, T0 + SH[1] - g);
            if (pc.length < 3) continue;
            const key = gi + ':' + gj; (sheets.get(key) || sheets.set(key, { S0, T0, pcs: [] }).get(key)).pcs.push(pc);
          }
        }
        for (const { S0, T0, pcs } of sheets.values()) {
          const xs = pcs.flat().map((q) => q[0]), ys = pcs.flat().map((q) => q[1]);
          items.push({ k: 'deck', r: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], pcs, sheet: [S0, T0] });
        }
      } else for (const [s0, t0, s1, t1] of F.deck) for (let s = s0; s < s1 - MM(1); s += SH[0]) for (let t = t0; t < t1 - MM(1); t += SH[1]) items.push({ k: 'deck', r: [s, t, Math.min(s1, s + SH[0]), Math.min(t1, t + SH[1])] });
      const cut = (list, yTop, L) => { for (const [s0, t0, s1, t1, tim] of list) { const len = Math.hypot(s1 - s0, t1 - t0), n = Math.max(1, Math.ceil(len / L)); for (let q = 0; q < n; q++) items.push({ k: 'beam', r: [s0 + (s1 - s0) * q / n, t0 + (t1 - t0) * q / n, s0 + (s1 - s0) * (q + 1) / n, t0 + (t1 - t0) * (q + 1) / n], yTop, tim: !!tim }); } };
      cut(F.sec, F.yDeck, MM(2450)); cut(F.prim, F.ySec, MM(3900));
      const onStair = stairFoot(this.stairs?.() || []);
      for (const [x, z, f0, top, alongT] of F.props) if (!onStair(x, z)) items.push({ k: 'prop', x, z, f0, top, sy: alongT ? Math.PI / 2 : 0 });
      // a piece at rest where it stands: its place [x, y, z] (the deck sheet's / beam's middle, the prop's foot)
      for (const it of items) {
        if (it.k === 'prop') { it.at = [it.x, it.f0, it.z]; continue; }
        const [x, z] = toWorld(b, (it.r[0] + it.r[2]) / 2, (it.r[1] + it.r[3]) / 2); it.at = [x, it.k === 'deck' ? b.top - MM(SLAB.deck) / 2 : it.yTop - MM(SLAB.beamH) / 2, z];
      }
      if (reveal && reveal.id === b.id && b.id != null) {
        // (the forest of props first — from the walls out, then the primaries on them, the secondaries, the sheets)
        const cx = items.reduce((a, it) => a + it.at[0], 0) / items.length, cz = items.reduce((a, it) => a + it.at[2], 0) / items.length;
        // (as a crew works — the realist: a telescopic prop does not stand by itself; a row of props, at once its primary beam in their
        // fork heads, the next row — from the corner farthest out (a cantilever's free corner) back toward the walls; then the
        // secondaries across them, then the sheets)
        // (reveal.from [x, z]: where the crew starts — a film starts at the cantilevers' free corner)
        let far = items[0];
        if (reveal.from) { for (const it of items) if (Math.hypot(it.at[0] - reveal.from[0], it.at[2] - reveal.from[1]) < Math.hypot(far.at[0] - reveal.from[0], far.at[2] - reveal.from[1])) far = it; }
        else for (const it of items) if (Math.hypot(it.at[0] - cx, it.at[2] - cz) > Math.hypot(far.at[0] - cx, far.at[2] - cz)) far = it;
        const sOf = (it) => (it.k === 'prop' ? toFrame(b, it.x, it.z)[0] : (it.r[0] + it.r[2]) / 2), sFar = sOf(far), dFar = (it) => Math.hypot(it.at[0] - far.at[0], it.at[2] - far.at[2]) / S;
        const lines = [...new Set(items.filter((it) => it.k === 'beam' && it.yTop !== F.yDeck).map((it) => Math.round(sOf(it) / MM(50))))].sort((p, q) => Math.abs(p * MM(50) - sFar) - Math.abs(q * MM(50) - sFar));
        const row = (it) => { const s0 = sOf(it); let bi = 0, bd = Infinity; lines.forEach((k, i) => { const dd = Math.abs(k * MM(50) - s0); if (dd < bd) { bd = dd; bi = i; } }); return bi; };
        for (const it of items) {
          const prim = it.k === 'beam' && it.yTop !== F.yDeck;
          it.row = row(it); it.prim = prim;
          it.o = it.k === 'prop' || prim ? row(it) * 1e6 + (prim ? 5e5 : 0) + dFar(it) : (it.k === 'beam' ? 1e9 : 2e9) + dFar(it);
        }
        items.sort((p1, p2) => p1.o - p2.o);
        // (the piece going on now — the last shown — is let down onto its place over its share of u: a sheet onto the beams, a
        // prop set on its sole; the film's hammer and camera go to it: this.revealTip)
        this.revealKinds = { deck: 0, beam: 0, prop: 0 }; for (const it of items) this.revealKinds[it.k]++;
        const nf = items.length * Math.max(0, Math.min(1, reveal.u)), n = Math.ceil(nf - 1e-9);
        items.splice(n);
        // (a prop whose row's primary beam is not on yet stands in a tripod — the realist: a 4 m telescopic prop never stands by itself)
        { const rows = new Set(items.filter((it) => it.prim).map((it) => it.row)); for (const it of items) if (it.k === 'prop') it.lone = !rows.has(it.row); }
        const tip = items[n - 1];
        if (tip) { tip.down = Math.max(0, Math.min(1, nf - (n - 1))); this.revealTip = { k: tip.k, at: tip.at.slice(), r: tip.r?.slice(), frac: tip.down, n }; } else this.revealTip = null;
      }
      let strip = null;
      if (b.stripAt != null) {
        // (how far each piece is from what carries the slab: the cells over the walls — a flood out from them)
        const { ni, nj, c } = b, mask = plan(b).mask, D = deckOf(b), dist = new Float32Array(ni * nj).fill(1e9), q = [];
        for (let k = 0; k < ni * nj; k++) if (mask[k] && !D[k]) { dist[k] = 0; q.push(k); }
        for (let h = 0; h < q.length; h++) { const k = q[h], i = k % ni, j = (k / ni) | 0; for (const [a2, d2] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) { if (a2 < 0 || d2 < 0 || a2 >= ni || d2 >= nj) continue; const k2 = d2 * ni + a2; if (dist[k2] > dist[k] + 1) { dist[k2] = dist[k] + 1; q.push(k2); } } }
        const dAt = (x, z) => { const k = cellAt(b, x, z); return k >= 0 && dist[k] < 1e9 ? dist[k] * c : 0; };
        const ORD = { deck: 0, beam: 1, prop: 2 };   // (in a bay: the sheets and the beams down, then its props out)
        for (const it of items) { it.d = dAt(it.at[0], it.at[2]); it.bay = Math.round(it.d / MM(1500)); }
        items.sort((p1, p2) => p2.bay - p1.bay || ORD[p1.k] - ORD[p2.k] || p2.d - p1.d);
        // the stack: off the slab, on clear ground — out past the side nearest the plot's middle
        strip = { u: now - b.stripAt, pile: this._pileSpot(b, items, terrain, floor), n: { deck: 0, beam: 0, prop: 0 } };
        const ST = stripTiming(items.length); strip.ST = ST;
        items.forEach((it, i) => { it.t0 = i * ST.slot; });
        this.order = items.map((it) => it.bay);   // (for the tests: from the cantilever's edge back)
        (this.propsLeft ||= {})[b.id] = items.filter((it) => it.k === 'prop' && strip.u < it.t0).map((it) => it.at.slice());   // (each slab's props still standing — a film's last one close)
        if (strip.u < items.length * ST.slot + ST.carry) this.stripping = true; else this.done.push(b.id);
      }
      // where a piece is now: in place, being carried (let down, lifted a little, walked over), or on the stack
      const pose = (it) => {
        if (it.down != null && it.down < 1) return { p: [it.at[0], it.at[1] + (1 - it.down) * MM(260), it.at[2]], lie: 0 };
        if (!strip || strip.u < it.t0) return null;
        const tgt = this._stackPos(it, strip, yaw, ux, uz), v = Math.min(1, (strip.u - it.t0) / strip.ST.carry);
        if (v >= 1) return { p: tgt, lie: 1 };
        if (strip.ST.lapse) return null;   // (in place till its turn — let down alone it went through the beams under it: the realist)
        const dn = Math.min(1, v / 0.25), w = Math.max(0, (v - 0.25) / 0.75), e = w * w * (3 - 2 * w);
        const y0 = it.at[1] - MM(150) * dn, p = [it.at[0] + (tgt[0] - it.at[0]) * e, y0 + (tgt[1] - y0) * e + Math.sin(e * Math.PI) * MM(250), it.at[2] + (tgt[2] - it.at[2]) * e];
        return { p, lie: it.k === 'prop' ? Math.min(1, v / 0.35) : 0 };
      };
      // (the piece being carried now — the film's camera follows it)
      if (strip) { let cur = null; for (const it of items) if (strip.u >= it.t0 && strip.u < it.t0 + strip.ST.carry) cur = it; const ps = cur ? pose(cur) : null; this.stripTip = ps ? ps.p.slice() : null; }
      // the deck: plywood 18 mm, its top under the concrete
      const pos = [], uv = [], idx = [], sheet = MM(1220);
      // (uvs: in the atlas — the sheet's own cell, the part of it a cut sheet is; without the atlas, the photo by the metre)
      const quad = (a, bb, c2, d, uvs) => { const o = pos.length / 3; [a, bb, c2, d].forEach((v, k) => { pos.push(...v); if (uvs) uv.push(...uvs[k]); else uv.push(v[0] / sheet, v[2] / sheet); }); idx.push(o, o + 1, o + 2, o, o + 2, o + 3); };
      const slabBox = (cs, yT, yB, top, edge) => {
        const v = (k, y) => [cs[k][0], y, cs[k][1]];
        quad(v(0, yT), v(3, yT), v(2, yT), v(1, yT), top && [top[0], top[3], top[2], top[1]]);   // top
        quad(v(0, yB), v(1, yB), v(2, yB), v(3, yB), top && [edge, edge, edge, edge]);   // underside
        for (let k = 0; k < 4; k++) { const k2 = (k + 1) % 4; quad(v(k, yB), v(k2, yB), v(k2, yT), v(k, yT), top && [edge, edge, edge, edge]); }
      };
      // (a sheet of pieces: each piece a prism — the top, the underside, its sides; the atlas by the sheet's own place)
      const prism = (pc, yT, yB, dx, dy, dz, U, V, edge) => {
        const w = pc.map(([s2, t2]) => toWorld(b, s2, t2)).map(([x, z]) => [x + dx, z + dz]), o = pos.length / 3, n = w.length;
        for (const [k, [x, z]] of w.entries()) { pos.push(x, yT + dy, z); uv.push(...(U ? [U(pc[k][0]), V(pc[k][1])] : [x / sheet, z / sheet])); }
        for (const [x, z] of w) { pos.push(x, yB + dy, z); uv.push(...(edge || [x / sheet, z / sheet])); }
        // (the frame's s, t is right-handed in plan as toWorld turns it: the fan wound so the top faces up)
        for (let k = 1; k < n - 1; k++) { idx.push(o, o + k + 1, o + k); idx.push(o + n, o + n + k, o + n + k + 1); }
        for (let k = 0; k < n; k++) { const k2 = (k + 1) % n; quad([w[k][0], yB + dy, w[k][1]], [w[k2][0], yB + dy, w[k2][1]], [w[k2][0], yT + dy, w[k2][1]], [w[k][0], yT + dy, w[k][1]], edge && [edge, edge, edge, edge]); }
      };
      for (const it of items) {
        if (it.k !== 'deck') continue;
        if (it.pcs) {
          const ps = pose(it), [S0, T0] = it.sheet, dx = ps ? ps.p[0] - it.at[0] : 0, dz = ps ? ps.p[2] - it.at[2] : 0, dy = ps ? ps.p[1] - it.at[1] : 0;
          let U = null, V = null, edge = null;
          if (this.atlas) {
            const h = Math.abs(Math.sin((Math.round(S0 / MM(10)) * 12.9898 + Math.round(T0 / MM(10)) * 78.233 + (b.id || 0) * 3.7)) * 43758.5453) % 1, cell = Math.floor(h * 4), flip = h * 8 % 2 > 1;
            const cu = (cell % 2) * 0.5, cv = Math.floor(cell / 2) * 0.5;
            U = (sv) => cu + (flip ? 1 - (sv - S0) / SH[0] : (sv - S0) / SH[0]) * 0.5; V = (tv) => cv + (flip ? 1 - (tv - T0) / SH[1] : (tv - T0) / SH[1]) * 0.5; edge = [cu + 0.002, cv + 0.002];
          }
          for (const pc of it.pcs) prism(pc, b.top, F.yDeck, dx, dy, dz, U, V, edge);
          continue;
        }
        // (each sheet 1 mm in from its neighbours: the joint between them, dark)
        const g = MM(1), [s0, t0, s1, t1] = it.r, cs = [[s0 + g, t0 + g], [s1 - g, t0 + g], [s1 - g, t1 - g], [s0 + g, t1 - g]].map(([s2, t2]) => toWorld(b, s2, t2)), ps = pose(it);
        let top = null, edge = null;
        if (this.atlas) {
          const h = Math.abs(Math.sin((Math.round(s0 / MM(10)) * 12.9898 + Math.round(t0 / MM(10)) * 78.233 + (b.id || 0) * 3.7)) * 43758.5453) % 1, cell = Math.floor(h * 4), flip = h * 8 % 2 > 1;
          const cu = (cell % 2) * 0.5, cv = Math.floor(cell / 2) * 0.5, fu = (s1 - s0) / MM(1220), fv = (t1 - t0) / MM(2440);
          const U = (a) => cu + (flip ? 1 - a : a) * 0.5, Vv = (a) => cv + (flip ? 1 - a : a) * 0.5;
          top = [[U(0), Vv(0)], [U(fu), Vv(0)], [U(fu), Vv(fv)], [U(0), Vv(fv)]]; edge = [cu + 0.002, cv + 0.002];
        }
        if (!ps) { slabBox(cs, b.top, F.yDeck, top, edge); continue; }
        const dx = ps.p[0] - it.at[0], dz = ps.p[2] - it.at[2], dy = ps.p[1] - it.at[1];
        slabBox(cs.map(([x, z]) => [x + dx, z + dz]), b.top + dy, F.yDeck + dy, top, edge);
      }
      if (idx.length) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.setIndex(idx); g.computeVertexNormals();
        const mesh = new THREE.Mesh(g, this.deckMat);
        mesh.castShadow = mesh.receiveShadow = true; mesh.userData.uOwner = b.id ?? null;
        this.decks.add(mesh);
      }
      // the brackets a beam by a wall's face rests on (the realist 380): a galvanised steel angle — its web 180 on the face with two M12
      // anchors and nuts, its shelf under the beam (the beam's bottom on it), a gusset under the shelf
      if (F.brackets.length) {
        const geos = [], put = (g, x, y, z, yaw) => { g.applyMatrix4(new THREE.Matrix4().makeRotationY(yaw)); g.translate(x, y, z); geos.push(g); };
        for (const [x, z, y, dx, dz, depth] of F.brackets) {
          const L = Math.hypot(dx, dz), yaw = Math.atan2(-dz, dx), ox = dx / L, oz = dz / L, sh = L + MM(60), W = MM(100), T = MM(6);
          put(new THREE.BoxGeometry(T, MM(180), W), x + ox * T / 2, y - MM(90), z + oz * T / 2, yaw);   // (the web on the face)
          put(new THREE.BoxGeometry(sh, T, W), x + ox * sh / 2, y - T / 2, z + oz * sh / 2, yaw);   // (the shelf)
          const gs = new THREE.BoxGeometry(Math.hypot(sh * 0.7, MM(150)), T, T); gs.applyMatrix4(new THREE.Matrix4().makeRotationZ(Math.atan2(MM(150), sh * 0.7))); put(gs, x + ox * sh * 0.35, y - MM(80), z + oz * sh * 0.35, yaw);   // (the gusset)
          for (const k of [-1, 1]) { const nut = new THREE.CylinderGeometry(MM(10), MM(10), MM(12), 6); nut.rotateZ(Math.PI / 2); put(nut, x + ox * MM(12), y - MM(90) + k * MM(50), z + oz * MM(12), yaw); }   // (the anchors' nuts)
          // (through the wall — the realist 384: a bolt M16 right through the masonry, a plate 100 × 100 × 8 and a nut on its inner face)
          if (depth > MM(50)) for (const k of [-1, 1]) {
            const yy = y - MM(90) + k * MM(50), rod = new THREE.CylinderGeometry(MM(8), MM(8), depth + MM(30), 8); rod.rotateZ(Math.PI / 2); put(rod, x - ox * (depth / 2 - MM(15)), yy, z - oz * (depth / 2 - MM(15)), yaw);
            put(new THREE.BoxGeometry(T + MM(2), MM(100), MM(100)), x - ox * (depth + MM(4)), yy, z - oz * (depth + MM(4)), yaw);
            const nut = new THREE.CylinderGeometry(MM(13), MM(13), MM(14), 6); nut.rotateZ(Math.PI / 2); put(nut, x - ox * (depth + MM(14)), yy, z - oz * (depth + MM(14)), yaw);
          }
        }
        const mesh = new THREE.Mesh(mergeGeometries(geos.map((g) => g.index ? g.toNonIndexed() : g)), this.bracketMat ||= new THREE.MeshStandardMaterial({ color: 0xb9bcbf, metalness: 0.5, roughness: 0.45 }));
        mesh.castShadow = mesh.receiveShadow = true; mesh.userData.uOwner = b.id ?? null; this.decks.add(mesh);
      }
      // the beams: H20 timber (80 × 200 mm)
      for (const it of items) {
        if (it.k !== 'beam' || nb >= this.max.beams || nt >= this.max.beams) continue;
        const [s0, t0, s1, t1] = it.r, [x0, z0] = toWorld(b, s0, t0), [x1, z1] = toWorld(b, s1, t1), L = Math.hypot(x1 - x0, z1 - z0), ps = pose(it);
        Q.setFromAxisAngle(_Y, ps?.lie ? yaw : Math.atan2(-(z1 - z0), x1 - x0));   // (on the stack: all one way)
        m.compose(ps ? P.fromArray(ps.p) : P.fromArray(it.at), Q, Sv.set(L, MM(SLAB.beamH), MM(it.tim ? 100 : SLAB.beamW)));
        if (it.tim) { this.timber.setMatrixAt(nt, m); own.timber[nt++] = b.id ?? null; } else { this.beams.setMatrixAt(nb, m); own.beams[nb++] = b.id ?? null; }
      }
      // the props: a plate on the floor, the painted tube, the galvanised one out of it, the head plate; carried — wound in
      // short and laid down, its sole taken with it
      for (const it of items) {
        if (it.k !== 'prop' || np >= this.max.props) continue;
        const { x, z, f0, top } = it, ps = pose(it);
        const sole = MM(50), f = f0 + sole, pl = MM(8), h0 = top - f - 2 * pl, h = ps ? Math.min(h0, MM(1800)) : h0, lo = h0 * 0.55;
        if (!ps || it.down != null) {
          // (a prop being set up: stood on its sole, its inner tube run up to the head — it.down of the way)
          const hh = it.down != null ? lo + (h0 - lo) * it.down : h0;
          Q.setFromAxisAngle(_Y, yaw + (it.sy || 0)); this.soles.setMatrixAt(np, m.compose(P.set(x, f0 + sole / 2, z), Q, Sv.set(MM(600), sole, MM(200)))); own.soles[np] = b.id ?? null;   // (along its beam: the realist 384)
          Q.identity();
          this.tubeLo.setMatrixAt(np, m.compose(P.set(x, f + pl + lo / 2, z), Q, Sv.set(MM(30), lo, MM(30))));
          this.tubeHi.setMatrixAt(np, m.compose(P.set(x, f + pl + lo + (hh - lo) / 2, z), Q, Sv.set(MM(24), hh - lo + MM(60), MM(24))));
          own.tubeLo[np] = own.tubeHi[np] = b.id ?? null; np++;
          // (the base plate; on top the fork head — a U the beam sits in: its plate and its two cheeks either side of the beam)
          { const y = f + pl / 2; this.plates.setMatrixAt(nq, m.compose(P.set(x, y, z), Q, Sv.set(MM(150), pl, MM(150)))); own.plates[nq++] = b.id ?? null; }
          // (the tripod: three legs of tube Ø30, 0,65 m, from a clamp 0,55 m up the outer tube out to the ground at 120° — off once the beam is on)
          if (it.lone && nq < this.max.props * 7 - 6) for (let k = 0; k < 3; k++) {
            const a = yaw + k * 2 * Math.PI / 3 + 0.4, r = MM(420), yC = f + MM(550), L = Math.hypot(r, yC - f0), tilt = Math.atan2(r, yC - f0);
            const Qt = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, a, 0)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), tilt));
            m.compose(P.set(0, 0, 0), Qt, Sv.set(MM(28), L, MM(28)));
            // (its middle: half way from the clamp to the foot, the foot r out along the leg's own direction)
            const dx = Math.cos(a) * r, dz = -Math.sin(a) * r; m.setPosition(x + dx / 2, (yC + f0) / 2, z + dz / 2); this.plates.setMatrixAt(nq, m); own.plates[nq++] = b.id ?? null;
          }
          { const yb = yaw + (it.sy ?? Math.PI / 2) - Math.PI / 2, y = f + pl + hh + pl / 2, Qf = new THREE.Quaternion().setFromAxisAngle(_Y, yb + Math.PI / 2);   // (the fork across its beam)
            this.plates.setMatrixAt(nq, m.compose(P.set(x, y, z), Qf, Sv.set(MM(160), pl, MM(110)))); own.plates[nq++] = b.id ?? null;
            for (const sd of [-1, 1]) { const ox = -Math.sin(yaw + Math.PI / 2) * 0, oc = MM(SLAB.beamW / 2 + 5) * sd, dx = Math.cos(yb) * oc, dz = -Math.sin(yb) * oc;
              this.plates.setMatrixAt(nq, m.compose(P.set(x + dx + ox, y + MM(55), z + dz), Qf, Sv.set(MM(160), MM(100), MM(8)))); own.plates[nq++] = b.id ?? null; } }
          continue;
        }
        // (tipped from upright to lying along the stack's way, about its middle; the sole goes on the stack beside)
        const ang = ps.lie * Math.PI / 2, Qt = new THREE.Quaternion().setFromAxisAngle(_Y, yaw).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -ang));
        const axis = new THREE.Vector3(0, 1, 0).applyQuaternion(Qt), mid = new THREE.Vector3().fromArray(ps.p).add(new THREE.Vector3(0, MM(15) + (1 - ps.lie) * h / 2, 0));
        const L1 = Math.min(lo, h * 0.6), L2 = h - L1;
        this.tubeLo.setMatrixAt(np, m.compose(P.copy(mid).addScaledVector(axis, -h / 2 + L1 / 2), Qt, Sv.set(MM(30), L1, MM(30))));
        this.tubeHi.setMatrixAt(np, m.compose(P.copy(mid).addScaledVector(axis, h / 2 - L2 / 2), Qt, Sv.set(MM(24), L2, MM(24))));
        Q.setFromAxisAngle(_Y, yaw); this.soles.setMatrixAt(np, m.compose(P.copy(mid).addScaledVector(axis, -h / 2 - MM(30)).add(new THREE.Vector3(0, -MM(10), 0)), Qt, Sv.set(MM(600), sole, MM(200))));
        own.tubeLo[np] = own.tubeHi[np] = own.soles[np] = b.id ?? null; np++;
      }
    }
    this.beams.count = nb; this.timber.count = nt; this.tubeLo.count = this.tubeHi.count = this.soles.count = np; this.plates.count = nq;
    for (const im of [this.beams, this.tubeLo, this.tubeHi, this.plates, this.soles, this.timber]) { im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); }
  }
  // the stack's spot: 2,5 m out past the slab's sides (the one toward the plot's middle first), on the ground (no concrete there)
  _pileSpot(b, items, terrain, floor) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const it of items) { x0 = Math.min(x0, it.at[0]); x1 = Math.max(x1, it.at[0]); z0 = Math.min(z0, it.at[2]); z1 = Math.max(z1, it.at[2]); }
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, o = MM(2500);
    const cand = [[cx, z1 + o], [x1 + o, cz], [cx, z0 - o], [x0 - o, cz], [x1 + o, z1 + o], [x0 - o, z1 + o], [x1 + o, z0 - o], [x0 - o, z0 - o]];
    cand.sort((p1, p2) => Math.hypot(p1[0], p1[1]) - Math.hypot(p2[0], p2[1]));
    const T = terrain, clear = ([x, z]) => !T || (T.inside(x, z) && !(T.conc[T.index(x, z)] > 1e-6));
    const [x, z] = cand.find(clear) || cand[0];
    return { x, z, y: T ? T.heightAt(x, z) : floor(x, z, Infinity) };
  }
  // a piece's place on the stack: three heaps side by side along the slab's way — the plywood, the beams, the props
  _stackPos(it, strip, yaw, ux, uz) {
    const P0 = strip.pile, k = (it.sk ??= strip.n[it.k]++), nx = -uz, nz = ux;
    const at = (a, c2, y) => [P0.x + ux * a + nx * c2, P0.y + y, P0.z + uz * a + nz * c2];
    if (it.k === 'deck') return at(-MM(1700), 0, MM(18) * k + MM(9));
    if (it.k === 'beam') { const row = k % 8, lay = (k / 8) | 0; return at(MM(500), (row - 3.5) * MM(110), MM(100) + lay * MM(202)); }
    const row = k % 10, lay = (k / 10) | 0; return at(MM(2400), (row - 4.5) * MM(70), MM(16) + lay * MM(30));
  }
}
// Four sheets of a shuttering plywood that has done its turns (an atlas 2 × 2, a sheet 512 × 1024 a cell, its long side along v):
// the photo of the film under; the film's own tone a sheet; lighter scuffs, the grey of old pours (splashes, dried runs of laitance
// along the edges), nail holes, the edges darker; the roughness — the release oil's sheen in patches, rougher where worn
let _atlas = null;
function plyAtlas(img) {
  if (_atlas) return _atlas;
  if (!img || !img.width) return null;
  const W = 1024, H = 2048, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d', { willReadFrequently: true }), rc = document.createElement('canvas'); rc.width = W / 2; rc.height = H / 2;
  const r = rc.getContext('2d');
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  r.fillStyle = 'rgb(140,140,140)'; r.fillRect(0, 0, W / 2, H / 2);
  for (let c = 0; c < 4; c++) {
    const x0 = (c % 2) * 512, y0 = Math.floor(c / 2) * 1024, turns = 0.3 + 0.7 * rnd();
    g.save(); g.beginPath(); g.rect(x0, y0, 512, 1024); g.clip();
    // the photo, a different part of it each sheet, tinted to the film's red-brown
    const sx = rnd() * Math.max(1, img.width - img.width * 0.5), sy = rnd() * Math.max(1, img.height - img.height * 0.5);
    g.drawImage(img, sx, sy, img.width * 0.5, img.height * 0.5, x0, y0, 512, 1024);
    g.globalCompositeOperation = 'multiply'; g.fillStyle = `rgb(${200 + 30 * rnd() | 0},${118 + 22 * rnd() | 0},${82 + 18 * rnd() | 0})`; g.fillRect(x0, y0, 512, 1024);
    g.globalCompositeOperation = 'source-over';
    // worn lighter: the boots, the bars dragged, the scraper — streaks and patches, more on an older sheet
    for (let i = 0; i < 60 * turns; i++) { g.strokeStyle = `rgba(214,170,130,${0.05 + 0.12 * rnd()})`; g.lineWidth = 1 + 6 * rnd(); const x = x0 + rnd() * 512, y = y0 + rnd() * 1024, a = rnd() * Math.PI; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * (20 + 140 * rnd()), y + Math.sin(a) * (20 + 140 * rnd())); g.stroke(); }
    for (let i = 0; i < 10 * turns; i++) { const x = x0 + rnd() * 512, y = y0 + rnd() * 1024, R = 20 + 70 * rnd(); const gr = g.createRadialGradient(x, y, 0, x, y, R); gr.addColorStop(0, `rgba(205,160,120,${0.18 * rnd()})`); gr.addColorStop(1, 'rgba(205,160,120,0)'); g.fillStyle = gr; g.fillRect(x - R, y - R, 2 * R, 2 * R); }
    // the grey of old pours: splashes and a dried run of laitance along an edge
    for (let i = 0; i < 26 * turns; i++) { const x = x0 + rnd() * 512, y = y0 + rnd() * 1024, R = 2 + 14 * rnd() ** 2; g.fillStyle = `rgba(${150 + 30 * rnd() | 0},${148 + 25 * rnd() | 0},${140 + 20 * rnd() | 0},${0.35 + 0.4 * rnd()})`; g.beginPath(); g.ellipse(x, y, R, R * (0.5 + 0.5 * rnd()), rnd() * 3, 0, Math.PI * 2); g.fill(); }
    for (const side of [0, 1]) if (rnd() < 0.8 * turns) { const xx = side ? x0 + 512 - 6 - 22 * rnd() : x0 + 6 + 22 * rnd(); g.fillStyle = `rgba(165,162,152,${0.25 + 0.3 * rnd()})`; for (let y = y0; y < y0 + 1024; y += 6) { const w = 4 + 18 * Math.abs(Math.sin(y * 0.013 + c)) * rnd(); g.fillRect(side ? xx - w : xx, y, w, 7); } }
    // nail holes from the edge boards and the old repairs; the sheet's edges darker (sealed, dirty)
    for (let i = 0; i < 30 * turns; i++) { const x = x0 + rnd() * 512, y = y0 + rnd() * 1024; g.fillStyle = 'rgba(40,24,16,0.7)'; g.beginPath(); g.arc(x, y, 1.6, 0, Math.PI * 2); g.fill(); }
    const eg = (gx0, gy0, gx1, gy1) => { const gr = g.createLinearGradient(gx0, gy0, gx1, gy1); gr.addColorStop(0, 'rgba(45,25,15,0.55)'); gr.addColorStop(1, 'rgba(45,25,15,0)'); return gr; };
    g.fillStyle = eg(x0, 0, x0 + 14, 0); g.fillRect(x0, y0, 14, 1024); g.fillStyle = eg(x0 + 512, 0, x0 + 498, 0); g.fillRect(x0 + 498, y0, 14, 1024);
    g.fillStyle = eg(0, y0, 0, y0 + 14); g.fillRect(x0, y0, 512, 14); g.fillStyle = eg(0, y0 + 1024, 0, y0 + 1010); g.fillRect(x0, y0 + 1010, 512, 14);
    g.restore();
    // roughness: the oil's sheen in soft patches (smoother), the worn and the grey rougher
    const rx = x0 / 2, ry = y0 / 2;
    for (let i = 0; i < 9; i++) { const x = rx + rnd() * 256, y = ry + rnd() * 512, R = 30 + 80 * rnd(); const gr = r.createRadialGradient(x, y, 0, x, y, R); gr.addColorStop(0, `rgba(70,70,70,${0.5 + 0.4 * rnd()})`); gr.addColorStop(1, 'rgba(70,70,70,0)'); r.fillStyle = gr; r.fillRect(x - R, y - R, 2 * R, 2 * R); }
    for (let i = 0; i < 40 * turns; i++) { r.fillStyle = 'rgba(215,215,215,0.5)'; r.fillRect(rx + rnd() * 256, ry + rnd() * 512, 2 + 10 * rnd(), 2 + 10 * rnd()); }
  }
  const map = new THREE.CanvasTexture(cv), rough = new THREE.CanvasTexture(rc);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  for (const t of [map, rough]) t.needsUpdate = true;
  _atlas = { map, rough };
  return _atlas;
}

// the crew's pace (game seconds): a piece after another, each let down and carried over
export const STRIP = { slot: 0.2, carry: 1.4, film: false, total: 2.5 };
// (in the game the whole stripping takes ≤ 2,5 s however many pieces — the owner, 2026-11-24: «2–3 сек максимум»; the films keep
// their own pace, piece by piece — STRIP.film, set by main.js)
// (game: a timelapse — each piece in its place till its turn, then on the stack: hundreds carried at once read as a swarm
// flying through the standing props — the realist; the bays one after another, from the cantilever's edge back)
export const stripTiming = (n) => STRIP.film ? STRIP : { carry: 0.35, slot: Math.min(STRIP.slot, (STRIP.total - 0.35) / Math.max(1, n)), lapse: true };

// what a prop stands on under a slab: the ground / the foundation, or a slab cast lower down
export function floorUnder(terrain, belts) {
  return (x, z, below) => {
    let h = terrain.inside(x, z) ? terrain.heightAt(x, z) : terrain.heightAt(Math.max(-terrain.halfX, Math.min(terrain.halfX, x)), Math.max(-terrain.halfZ, Math.min(terrain.halfZ, z)));
    // (a slab / a ring beam cast lower down: its concrete in the cell over the point, however
    // full the rest of it is — the props stand on it, not through it to the ground)
    for (const b of belts) {
      if ((b.kind === 'pool' && !b.stripped) || b.top > below) continue;   // (a pool's shell cast and stripped: the props over it stand on its floor / its walls' tops — a cantilever over the pool, the foreman)
      const k = cellAt(b, x, z), i = k >= 0 ? plan(b).index[k] : -1;
      if (i < 0) continue;
      const y = b.top + (b.lv?.[i] || 0) * S;
      if (y > b.top + MM(20) && y <= below) h = Math.max(h, y);
    }
    return h;
  };
}

// the plan of the stairs (their flights, the formwork's sides, a spiral's circle): (x, z) => on one of them
function stairFoot(stairs) {
  const fs = stairs.map((r) => {
    const M = r.kind === 'ready' ? STAIR_MODELS[r.model] : null;
    if (M?.spiral) return (x, z) => Math.hypot(x - r.x, z - r.z) < MM(M.D * 500 + 150);
    const N = stairNums(r), [ux, uz] = r.dir;
    return (x, z) => { const dx = x - r.x, dz = z - r.z, a = (dx * ux + dz * uz) / MM(1), b = (dz * ux - dx * uz) / MM(1); return a > -200 && a < N.L + 200 && Math.abs(b) < r.w / 2 + 200; };
  });
  return (x, z) => fs.some((f) => f(x, z));
}
