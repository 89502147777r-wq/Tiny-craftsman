import * as THREE from 'three';
import { MODEL_SCALE } from '../config.js';
import { canvas, asTex, normalOf, gravelTex } from './roof.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { aeratedTexture } from './walls.js';
import { aacLook } from './aacLook.js';
import { buildRoofWindow, rwinSpan } from './roofWindows.js';
import { printLogo } from './brandPrint.js';
import { woodMats } from './sills.js';

// A pitched roof (скатная крыша) over the house, built up layer by layer:
//   plate   – the wall plate (мауэрлат) 150 × 150 on the top of the walls, and the masonry
//             the roof needs under it: the gables (фронтоны), on a mono-pitch roof its high
//             wall and the slopes of its ends,
//   joists  – the ceiling joists 50 × 200 every 600 across the house, from plate to plate,
//   ridge   – the ridge purlin 150 × 200 on posts 100 × 100 (≤ 3 m apart) standing on the
//             joists; the gables carry its ends,
//   frame   – the rafters 50 × 200 every 600 off the purlin, the collar ties; the hip
//             rafters and the jack rafters; the valley rafters where two wings meet,
//   memb    – the membrane on the rafters,
//   battens – the counter-battens 50 × 50 and the battens across (350 for the metal tile,
//             300 for the standing seam), or a deck of OSB for the shingles,
//   cover   – the covering: the metal tile (its waves and steps), the standing seam (its
//             ribs), the soft shingles; the valley flashing,
//   trim    – the ridge, the hips, the fascia, the verge boards, the soffits.
// The roof is made of WINGS (крылья): rectangles of the house, each with its own ridge. A
// plain house is one wing; an L, a T, a U — two, three. Each end of a wing is a gable, a hip
// or a JOIN: it runs on into the wing it meets, and where their slopes cut each other the
// valleys are (the roof over a point is the highest of the wings over it).
//   wing { cx, cz, ux, uz (along its ridge), A, B (half sizes to the outer faces of the
//          walls), e: [end at −a, end at +a] ('join' or free), x: [how far a join runs on],
//          style, pitch (its own; else the roof's), md (a mono-pitch wing: which way its
//          slope rises — 0: +d, 1: −d, 2: +a, 3: −a), abut (a mono-pitch lean-to: its high edge
//          against the wall of the house — a garage built on to it: no overhang there, no wall plate
//          on that wall but a ledger anchored to it, the abutment flashing up the wall) }
//   roof { y0 (the top of the walls), T (their thickness), po (the wall plate moved across them, mm out), style ('gable'|'hip'|'mono'),
//          pitch (°), cover { kind, col }, gut { kind, col } (the gutters: GUTTERS, GUTTER_COLOURS), wings: […], done: { stage: true | [[w, a0, a1]…] } }
// A stage laid by the finger is done over stretches along a wing's ridge (a0…a1).
const S = 1 / 1000 / MODEL_SCALE, MM = (v) => v * S;
export const PITCHED = { plate: 150, rafterW: 50, rafterH: 200, step: 600, eave: 500, gable: 400, cb: 50, batten: [25, 100], sheet: { metal: 1110, seam: 500, shingle: 1000 } };   // (sheet: the width a sheet covers — a metal tile 1180 wide, 1110 of it six waves, the seventh under the next)
export const ROOF_TYPES = { gable: 'Двускатная', hip: 'Вальмовая', mono: 'Односкатная' };
export const PITCHES = { gable: [25, 30, 35, 45], hip: [20, 25, 30, 35], mono: [8, 12, 15, 20] };
// any pitch within these (the chips above are the usual ones; ± steps between them)
export const PITCH_RANGE = { gable: [10, 60], hip: [10, 50], mono: [3, 35] };
export const COVERS = { metal: 'Металлочерепица', seam: 'Фальц', shingle: 'Мягкая черепица' };
export const COVER_COLOURS = {
  // (the RAL shades of the polyester coatings the sheets come in)
  metal: { ral3005: ['Вишня', 0x5e2129], ral8017: ['Шоколад', 0x45322e], ral7024: ['Графит', 0x474a51], ral6005: ['Зелёный мох', 0x2f4538], ral3011: ['Красно-коричневый', 0x781f19], ral3009: ['Оксидно-красный', 0x642424], ral8019: ['Серо-коричневый', 0x403a3a], ral8004: ['Медно-коричневый', 0x8e402a], ral9005: ['Чёрный', 0x111113] },
  seam: { ral7024: ['Графит', 0x45484d], ral7016: ['Антрацит', 0x383e42], ral9005: ['Чёрный', 0x17181a], zinc: ['Титан-цинк', 0x8d9295], copper: ['Медь', 0xa8653f] },
  // (the blends of granules: a few tones mixed, the tabs each a little different)
  shingle: { brown: ['Коричневая', ['#5a3d2b', '#432d20', '#6e4c35', '#30221a', '#7b5a40']], red: ['Красная', ['#76342a', '#5b2820', '#874436', '#43201b', '#935a48']], grey: ['Серая', ['#6a6c6e', '#4f5153', '#828486', '#3b3c3e', '#96989a']], green: ['Зелёная', ['#3c4f3e', '#2d3c2f', '#4d614e', '#232d24', '#5d705b']], black: ['Антрацит', ['#3a3a3c', '#2a2a2c', '#4b4b4e', '#1d1d1f', '#5a5a5d']], wood: ['Выветренное дерево', ['#6e6152', '#544a3f', '#857766', '#3f372f', '#97897a']] },
};
export const STAGES = [['plate', 'Мауэрлат и фронтоны'], ['joists', 'Лаги перекрытия'], ['ridge', 'Коньковый прогон'], ['frame', 'Стропила'], ['memb', 'Мембрана'], ['battens', 'Обрешётка'], ['cover', 'Покрытие'], ['trim', 'Конёк и планки'], ['gutter', 'Водосток']];
// the windows in the roof (мансардные окна): the same windows go into a slope (between the
// rafters, the covering cut round them, a flashing collar) or onto a flat roof (on a kerb)
export const RWIN = { s1: ['55 × 78', 550, 780], s2: ['78 × 118', 780, 1180], s3: ['78 × 140', 780, 1400], s4: ['114 × 118', 1140, 1180] };
export const RWIN_COLOURS = { graphite: ['Графит', 0x3a3d41], grey: ['Серый', 0x7a7f84], brown: ['Коричневый', 0x4a3426] };
// a shared value the sky sets: how hard it rains (the water out of the downpipes)
export const WATER = { rain: 0 };
// the ground under what comes down to it (a downpipe, a chain): the blind area's top where it is
export const GROUND = { at: null, normal: null };
export const MEMB = { roll: 1500, lap: 150, pitch: 1350, staple: 1410 };   // (the underlay: a roll 1.5 m wide, each row up over the last by 150)
export const FINGER = new Set(['joists', 'frame', 'memb', 'battens']);   // (laid along the wing by the finger; the covering carried from the tray piece by piece, the rest at one go)

// ---- the textures ----------------------------------------------------------------------------
const TEX = {};
let seed = 3; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
// (a slope's own covering, not its caps and trims — told apart by homeBake.js)
const sheetOf = (m) => { m.userData.sheet = 1; return m; };
function woodTex() {
  if (TEX.wood) return TEX.wood;
  const n = 256, c = canvas(n), g = c.getContext('2d');
  g.fillStyle = '#c9a274'; g.fillRect(0, 0, n, n);
  for (let i = 0; i < 90; i++) { g.strokeStyle = `rgba(${120 + rnd() * 40},${80 + rnd() * 30},${40},${0.15 + rnd() * 0.25})`; g.lineWidth = 0.6 + rnd() * 1.6; g.beginPath(); const y = rnd() * n; g.moveTo(0, y); for (let x = 0; x <= n; x += 16) g.lineTo(x, y + Math.sin(x * 0.03 + i) * 2); g.stroke(); }
  for (let i = 0; i < 6; i++) { g.fillStyle = 'rgba(90,55,25,0.45)'; g.beginPath(); g.ellipse(rnd() * n, rnd() * n, 3 + rnd() * 4, 2 + rnd() * 3, 0, 0, 6.28); g.fill(); }
  return (TEX.wood = asTex(c));
}
function membTex() {
  if (TEX.memb) return TEX.memb;
  const n = 512, c = canvas(n), g = c.getContext('2d');
  g.fillStyle = '#c9ced3'; g.fillRect(0, 0, n, n);
  for (let i = 0; i < 4000; i++) { g.fillStyle = `rgba(255,255,255,${rnd() * 0.08})`; g.fillRect(rnd() * n, rnd() * n, 2, 2); }
  g.fillStyle = 'rgba(30,80,150,0.4)'; g.fillRect(0, 46, n, 4);   // (the line for the overlap, 140 under the top edge: the next roll is laid along it — the realist)
  g.fillStyle = 'rgba(20,28,38,0.3)'; g.fillRect(0, n - 3, n, 3);   // (the lower edge: the shadow of its lap on the roll under it)
  const t = asTex(c); printLogo(c, t, { alpha: 0.6, tint: 'rgb(30,80,150)', w: 130, dy: 170, y0: 60 });   // (the maker's print: the game's logo — no real brand)
  return (TEX.memb = t);
}
function osbTex() {
  if (TEX.osb) return TEX.osb;
  const n = 512, c = canvas(n), g = c.getContext('2d');
  g.fillStyle = '#c8a46e'; g.fillRect(0, 0, n, n);
  for (let i = 0; i < 1600; i++) { const v = 120 + rnd() * 100; g.fillStyle = `rgba(${v + 30},${v},${v * 0.6},0.55)`; g.save(); g.translate(rnd() * n, rnd() * n); g.rotate(rnd() * 6.28); g.fillRect(-14, -3, 18 + rnd() * 26, 4 + rnd() * 5); g.restore(); }
  g.strokeStyle = 'rgba(60,40,20,0.6)'; g.lineWidth = 2; g.strokeRect(1, 1, n - 2, n - 2);
  return (TEX.osb = asTex(c));
}
// soft shingles: rows of hexagonal tabs (a tile 1000 × 572: four rows of 143 mm showing), each
// tab its own mix of the blend's granules; under each tab's lower edge the shadow of its
// thickness on the row below; the height for the normals: the tabs over the row under, grains
function shingleTex(cols) {
  const key = 'sh' + cols.join(); if (TEX[key]) return TEX[key];
  const n = 2048, m = 586, c = canvas(n, m), g = c.getContext('2d'), hc = canvas(n, m), h = hc.getContext('2d');
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const pal = cols.map(rgb), rows = 4, rh = m / rows, tw = n / 6;   // (2 m across: six tabs a row, less of a repeat)
  // (under the cut-outs: the layer below — the same granules, in shade)
  const mean = [0, 1, 2].map((i) => pal.reduce((a, q) => a + q[i], 0) / pal.length);
  g.fillStyle = `rgb(${mean.map((v) => v * 0.42).join(',')})`; g.fillRect(0, 0, n, m);
  for (let i = 0; i < 30000; i++) { const q = pal[Math.floor(rnd() * pal.length)], l = 0.3 + rnd() * 0.25; g.fillStyle = `rgb(${q.map((v) => v * l).join(',')})`; g.fillRect(rnd() * n, rnd() * m, 1.5, 1.5); }
  h.fillStyle = '#000'; h.fillRect(0, 0, n, m);
  // from the top row down: each row's tabs over the one above's lower part (as laid, from the eave up — seen the other way)
  for (let r = -1; r < rows + 1; r++) for (let k = -1; k < 7; k++) {
    const x0 = k * tw + (((r % 2) + 2) % 2 ? tw / 2 : 0), y0 = r * rh - rh * 0.2, cut = 26;
    const P = [[x0 + 3, y0], [x0 + tw - 3, y0], [x0 + tw - 3, y0 + rh * 0.78], [x0 + tw / 2 + cut, y0 + rh * 1.2], [x0 + tw / 2 - cut, y0 + rh * 1.2], [x0 + 3, y0 + rh * 0.78]];
    const path = (ctx) => { ctx.beginPath(); P.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); };
    // the shadow it casts down on the row below (its thickness, the light from above)
    g.save(); g.translate(0, 5); path(g); g.fillStyle = 'rgba(0,0,0,0.32)'; g.filter = 'blur(3px)'; g.fill(); g.restore();
    // the tab: its own tone of the blend, the granules of all of them
    // (a tab: the blend's mean, pulled a third of the way to one of its tones — a mosaic, not a checkerboard)
    const tone = pal[Math.floor(rnd() * pal.length)], sh = 0.93 + rnd() * 0.14, base = mean.map((v, i) => (v * 0.62 + tone[i] * 0.38) * sh);
    g.save(); path(g); g.clip();
    g.fillStyle = `rgb(${base.map((v) => Math.min(255, v)).join(',')})`; g.fillRect(x0, y0, tw, rh * 1.3);
    for (let i = 0; i < 2600; i++) { const q = pal[Math.floor(rnd() * pal.length)], l = 0.75 + rnd() * 0.5; g.fillStyle = `rgba(${q.map((v) => Math.min(255, v * l)).join(',')},${0.55 + rnd() * 0.45})`; const sz = 1 + rnd() * 1.6; g.fillRect(x0 + rnd() * tw, y0 + rnd() * rh * 1.25, sz, sz); }
    // (the sealing strip of bitumen across, under the next row — a darker band)
    g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(x0, y0 + rh * 0.05, tw, 6);
    g.restore();
    h.save(); path(h); h.clip(); h.fillStyle = '#b4b4b4'; h.fillRect(x0, y0, tw, rh * 1.3);
    for (let i = 0; i < 1400; i++) { const v = 150 + rnd() * 70; h.fillStyle = `rgb(${v},${v},${v})`; h.fillRect(x0 + rnd() * tw, y0 + rnd() * rh * 1.25, 1.5, 1.5); }
    h.restore();
  }
  return (TEX[key] = { map: asTex(c), normalMap: normalOf(hc, 5) });
}

// ---- the shape of a wing -----------------------------------------------------------------------
// local: a along the ridge, d across (v = (−uz, ux)); the height of the top of the rafters
export function wingShape(roof, w) {
  const style = w.style || roof.style || 'gable', pitch = w.pitch || roof.pitch || 35;
  const al = pitch * Math.PI / 180, tn = Math.tan(al), cs = Math.cos(al), mono = style === 'mono', md = mono ? (w.md || 0) : -1;
  const T = roof.T, po = MM(roof.po || 0), R = w.B - T / 2 + po + MM(75), Ra = w.A - T / 2 + po + MM(75);
  const base = roof.y0 + MM(PITCHED.plate) + MM(PITCHED.rafterH) / cs;
  const Oe = MM(PITCHED.eave), Og = MM(PITCHED.gable);
  // the ends: a join runs on into the wing it meets; a free end — a hip, or a gable (a mono-pitch
  // roof sloping along the ridge: its low end an eave)
  const ends = [0, 1].map((k) => (w.e[k] === 'join' ? 'join' : style === 'hip' ? 'hip' : 'gable'));
  const lowEnd = md === 2 ? 0 : md === 3 ? 1 : -1, ab = mono && !!w.abut, hiEnd = md === 2 ? 1 : md === 3 ? 0 : -1;
  const ext = [0, 1].map((k) => (ab && k === hiEnd ? 0 : ends[k] === 'join' ? (w.x?.[k] ?? 0) : ends[k] === 'hip' || k === lowEnd ? Oe : Og));
  const lo = -(w.A + ext[0]), hi = w.A + ext[1], side = md >= 2 ? Og : Oe;   // (a mono along the ridge: its long sides are verges)
  // (a lean-to: across, up to the face of the wall it leans on — no overhang on that side)
  const dLo = -(w.B + (ab && md === 1 ? 0 : side)), dHi = w.B + (ab && md === 0 ? 0 : side);
  const L = (x, z) => { const dx = x - w.cx, dz = z - w.cz; return [dx * w.ux + dz * w.uz, -dx * w.uz + dz * w.ux]; };
  const W = (a, d, y) => [w.cx + w.ux * a - w.uz * d, y, w.cz + w.uz * a + w.ux * d];
  const hipLim = (a) => (a < 0 ? (ends[0] === 'hip' ? Ra + a : Infinity) : (ends[1] === 'hip' ? Ra - a : Infinity));
  const run = (a, d) => (md === 0 ? R + d : md === 1 ? R - d : md === 2 ? Ra + a : md === 3 ? Ra - a : Math.min(R - Math.abs(d), hipLim(a)));
  const top = (a, d) => base + run(a, d) * tn;
  const inside = (a, d, o = 0) => a >= lo - o && a <= hi + o && d >= dLo - o && d <= dHi + o;
  return { style, pitch, al, tn, cs, R, Ra, base, Oe, Og, side, ext, ends, lo, hi, L, W, top, inside, mono, md, ab, ridge: base + R * tn, ridgeA: [ends[0] === 'hip' ? -(Ra - R) : lo, ends[1] === 'hip' ? Ra - R : hi] };
}
// the roof over a point: the highest of the wings over it (−∞: none)
export function roofTop(roof, shapes, x, z, skip = -1) {
  let h = -Infinity;
  shapes.forEach((f, i) => { if (i === skip) return; const [a, d] = f.L(x, z); if (f.inside(a, d)) h = Math.max(h, f.top(a, d)); });
  return h;
}
// the planes of a wing: x along the eave, t up the slope from the eave's edge; at(x, t) → [a, d];
// the stretch of x at t: [xa(t), xb(t)]; xa_ / xb_: what the edges are ('verge', 'hip', 'join');
// xd: x runs across the ridge (a mono-pitch roof sloping along it: then t is along a)
export function planes(roof, w, f) {
  const out = [], Le = w.B + f.Oe;
  if (f.md === 0 || f.md === 1) {
    const s = f.md === 0 ? 1 : -1;
    // (a lean-to: up to 15 mm off the wall it leans on — the high edge under the flashing)
    out.push({ key: 'm', L: (f.ab ? Le + w.B - MM(15) : 2 * Le) / f.cs, at: (x, t) => [x, s * (-Le + t * f.cs)], xa: () => f.lo, xb: () => f.hi, ea: f.ends[0], eb: f.ends[1], hiEdge: !f.ab });
    return out;
  }
  if (f.md >= 2) {
    const s = f.md === 2 ? 1 : -1, a0 = s > 0 ? f.lo : f.hi, Ls = w.B + f.side;
    out.push({ key: 'm', xd: true, L: (f.hi - f.lo) / f.cs, at: (x, t) => [a0 + s * t * f.cs, x], xa: () => -Ls, xb: () => Ls, ea: 'gable', eb: 'gable', hiEdge: !f.ab && f.ends[s > 0 ? 1 : 0] !== 'join', tOfA: (a) => (a - a0) * s / f.cs });
    return out;
  }
  for (const sg of [-1, 1]) {
    const dd = (t) => Math.max(0, Le - t * f.cs);
    out.push({ key: 's' + sg, sg, L: Le / f.cs, at: (x, t) => [x, sg * (Le - t * f.cs)], xa: (t) => (f.ends[0] === 'hip' ? -(f.Ra - f.R + dd(t)) : f.lo), xb: (t) => (f.ends[1] === 'hip' ? f.Ra - f.R + dd(t) : f.hi), ea: f.ends[0], eb: f.ends[1] });
  }
  for (const k of [0, 1]) if (f.ends[k] === 'hip') {
    const sg = k ? 1 : -1, Ae = w.A + f.Oe;
    out.push({ key: 'e' + sg, end: sg, L: Le / f.cs, at: (x, t) => [sg * (Ae - t * f.cs), x], xa: (t) => -Math.max(0, Ae - t * f.cs - (f.Ra - f.R)), xb: (t) => Math.max(0, Ae - t * f.cs - (f.Ra - f.R)), ea: 'hip', eb: 'hip' });
  }
  return out;
}
// the plane of a wing over a point (local a, d): its key, x, t
export function planeAt(roof, w, f, a, d) {
  const PL = planes(roof, w, f);
  let P;
  if (f.mono) P = PL[0];
  else {
    const hipSide = (a < 0 && f.ends[0] === 'hip') || (a > 0 && f.ends[1] === 'hip');
    P = hipSide && f.Ra - Math.abs(a) < f.R - Math.abs(d) ? PL.find((q) => q.end === Math.sign(a)) : PL.find((q) => q.sg === (d >= 0 ? 1 : -1));
  }
  if (!P) return null;
  const Le = w.B + f.Oe;
  let x, t;
  if (P.xd) { x = d; t = P.tOfA(a); }
  else if (P.key === 'm') { x = a; t = (d * (f.md === 0 ? 1 : -1) + Le) / f.cs; }
  else if (P.end) { x = d; t = (w.A + f.Oe - Math.abs(a)) / f.cs; }
  else { x = a; t = (Le - Math.abs(d)) / f.cs; }
  return { P, key: P.key, x, t };
}
// the stretches of a wing done in a stage: true — all; [[w, a0, a1]…]
// (a stretch: [a0, a1] along the wing — the slopes either side together, a hip end once it is
// reached; or [x0, x1, plane, t0, t1] on one plane only — t0…t1 up it, else the whole of it)
const spans = (done, k, wi, f) => (done === true ? [[f.lo - 1, f.hi + 1]] : (done || []).filter((s) => s[0] === wi).map((s) => s.slice(1)));
// the pieces of v0…v1 where hidden(v) is false (sampled every 50 mm)
function runs(v0, v1, hidden) {
  const out = [], n = Math.max(2, Math.ceil(Math.abs(v1 - v0) / MM(50)));
  let s = null;
  for (let k = 0; k <= n; k++) {
    const v = v0 + (v1 - v0) * k / n, h = hidden(v);
    if (!h && s == null) s = v;
    if ((h || k === n) && s != null) { out.push([s, h ? v0 + (v1 - v0) * (k - 1) / n : v]); s = null; }
  }
  return out;
}
const inSpans = (sp, a) => sp.some(([a0, a1, key]) => key == null && a >= a0 - 1e-7 && a <= a1 + 1e-7);
// a plane's stretches for a stage: in x (x along a), or in t (a slope along the ridge) — [[x0, x1, t0, t1]…]
export function planeSpans(P, sp, f) {
  const out = [], along = sp.filter((q) => q[2] == null);
  if (P.end) { if (inSpans(along, P.end > 0 ? f.hi - MM(100) : f.lo + MM(100))) out.push([-Infinity, Infinity, 0, Infinity]); }
  else if (P.xd) for (const [a0, a1] of along) { const t0 = P.tOfA(a0), t1 = P.tOfA(a1); out.push([-Infinity, Infinity, Math.min(t0, t1), Math.max(t0, t1)]); }
  else for (const [a0, a1] of along) out.push([a0, a1, 0, Infinity]);
  for (const q of sp) if (q[2] === P.key) out.push([q[0], q[1], q[3] ?? 0, q[4] ?? Infinity]);
  return out;
}
// the normal of a plane, and its directions along x and up t (world)
// the rafters of a plane: evenly, ≤ 600 apart, from wall to wall at a gable (the first and the last
// over the gable walls — the verge overhang is carried by the battens, no rafter out in the air),
// as far as the plane goes at a hip / where it joins another wing → { x0, step, n } (x0 + k·step)
export const membMat = () => mat('memb', () => new THREE.MeshStandardMaterial({ map: membTex(), roughness: 0.75, side: THREE.DoubleSide }));
export function rafterGrid(w, P) {
  const rw = MM(PITCHED.rafterW);
  let xs, xe;
  if (P.end) { xs = P.xa(0); xe = P.xb(0); }
  else if (P.xd) { xs = -w.B; xe = w.B; }
  else { xs = P.ea === 'gable' ? -w.A : P.xa(0); xe = P.eb === 'gable' ? w.A : P.xb(0); }
  const a = xs + rw / 2, b = xe - rw / 2, n = Math.max(1, Math.ceil((b - a) / MM(PITCHED.step) - 1e-6));
  return { x0: a, step: (b - a) / n, n };
}
// where a roll of the membrane [x0, x1, t0, t1] is stapled: into every rafter under it, in the lap over its top the next roll covers (not
// where another wing's roof or a window is) — the one list for the finger, for the crew and for the staples drawn: [[x, t], …] along x
export function stapleSpots(roof, wi, f, P, [x0, x1, t0 = 0, t1 = Infinity], wins = [], shapes = roof.wings.map((q) => wingShape(roof, q))) {
  const w = roof.wings[wi], G = rafterGrid(w, P), t = Math.min(Math.min(t1, P.L) - MM(60), t0 + MM(MEMB.staple)), e = MM(20), out = [];
  for (let k = 0; k <= G.n; k++) {
    const x = G.x0 + k * G.step; if (x < x0 || x >= x1 || x < P.xa(t) + e || x > P.xb(t) - e) continue;
    const [a, d] = P.at(x, t), q = f.W(a, d, 0); if (roofTop(roof, shapes, q[0], q[2], wi) > f.top(a, d) + MM(5)) continue;
    if (wins.some((v) => { if (v.wi !== wi || v.plane !== P.key) return false; const [, W1, H1] = RWIN[v.key] || RWIN.s2, [W2, H2] = rwinSpan(v.wtype, W1, H1); return Math.abs(x - v.x) < MM(W2 / 2 + 100) && Math.abs(t - v.t) < MM(H2 / 2 + 80); })) continue;
    out.push([x, t]);
  }
  return out;
}
// (a staple 12 × 1,4 across its rafter, its back lying on its roll; a roll's lower edge lies on the roll under it, 0,8 over it in the lap, every one — the water runs off it)
export const rollOff = (t0, t = Infinity) => MM(1 + (t0 > MM(100) ? 0.8 * Math.max(0, Math.min(1, (t0 + MM(MEMB.lap + 40) - t) / MM(40))) : 0));
// the rolls a stretch of the plane is laid of, from the eave up: [[t0, t1], …]
// (what is left under the ridge no more than the lap is under the last roll already: no row of its own)
export function membRows(P, t0 = 0, t1 = Infinity) { const T = Math.min(t1, P.L), out = []; if (T - t0 <= MM(MEMB.roll + 1)) return [[t0, T]]; for (let t = t0; t < T - MM(MEMB.lap) - 1e-6; t += MM(MEMB.pitch)) out.push([t, Math.min(T, t + MM(MEMB.roll))]); return out; }
// one roll laid [x0, x1, t0, t1], as a mesh
export function membSheet(roof, wi, f, P, [x0, x1, t0, t1], wins = [], shapes = roof.wings.map((q) => wingShape(roof, q))) {
  const F = frameOf(f, P), rd = F.ex.clone().cross(F.et).dot(F.n) > 0 ? 1 : -1, W = MM(MEMB.roll);   // (rd: the maker's print read from outside on every plane)
  const hs = wins.filter((q) => q.wi === wi && q.plane === P.key).map((q) => { const [, W1, H1] = RWIN[q.key] || RWIN.s2, [W2, H2] = rwinSpan(q.wtype, W1, H1); return [q.x - MM(W2 / 2 + 75), q.x + MM(W2 / 2 + 75), q.t - MM(H2 / 2 + 60), q.t + MM(H2 / 2 + 80)]; });
  const even = (a, b, d) => { const n = Math.max(1, Math.ceil((b - a) / d)); return Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n); }, lap = [t0 + MM(MEMB.lap), t0 + MM(MEMB.lap + 40)];
  const grid = { xs: (a, b) => even(a, b, MM(150)), ts: (a, b) => (b > lap[1] + MM(20) ? [a, ...lap, ...even(lap[1], b, MM(150)).slice(1)] : even(a, b, MM(75))) };
  const r = sheet({ f, wi, roof, shapes }, P, 0, 0, 0, (x, t) => rollOff(t0, t), (x, t) => [rd * x / W, (t - t0) / W], x0, x1, t0, t1, hs, grid); return r && new THREE.Mesh(r.g, membMat());
}
export function stapleMesh(F, spots, t0) {
  const B = new Beams(), ex = new THREE.Vector3().crossVectors(F.et, F.n).normalize().multiplyScalar(MM(6));
  for (const [x, t] of spots) { const p = F.pt(x, t, rollOff(t0, t) + MM(0.8)); B.add(p.clone().sub(ex).toArray(), p.clone().add(ex).toArray(), MM(1.6), MM(1.4), F.n); }
  const m = B.mesh(mat('staple', () => new THREE.MeshStandardMaterial({ color: 0xb9bec3, roughness: 0.35, metalness: 0.9 }))); if (m) m.name = 'staples'; return m;
}
export function frameOf(f, P) {
  const xm = (P.xa(0) + P.xb(0)) / 2, p = (x, t) => { const [a, d] = P.at(x, t); return new THREE.Vector3(...f.W(a, d, f.top(a, d))); };
  const ex = p(xm + 1e-4, 1e-4).sub(p(xm, 1e-4)).normalize(), et = p(xm, 2e-4).sub(p(xm, 1e-4)).normalize();
  const n = new THREE.Vector3().crossVectors(ex, et).normalize(); if (n.y < 0) n.negate();
  return { n, ex, et, pt: (x, t, off = 0) => p(x, t).addScaledVector(n, off) };
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
// beams: a box from p0 to p1, w wide, h deep (h in the vertical plane through it)
class Beams {
  constructor() { this.list = []; }
  add(p0, p1, w, h, up = null) {
    const a = new THREE.Vector3(...p0), b = new THREE.Vector3(...p1), x = b.clone().sub(a), L = x.length();
    if (L < 1e-7) return;
    x.normalize();
    // (its depth: up, or square to the roof's plane when given its normal)
    let z = new THREE.Vector3().crossVectors(x, up || new THREE.Vector3(0, 1, 0));
    if (z.lengthSq() < 1e-6) z.set(0, 0, 1); z.normalize();
    const y = new THREE.Vector3().crossVectors(z, x);
    _m.makeBasis(x, y, z); _q.setFromRotationMatrix(_m);
    this.list.push(_m.compose(_p.copy(a).add(b).multiplyScalar(0.5), _q, _s.set(L, h, w)).clone());
  }
  mesh(mat) {
    if (!this.list.length) return null;
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, this.list.length);
    this.list.forEach((x, i) => m.setMatrixAt(i, x));
    m.castShadow = m.receiveShadow = true; return m;
  }
}

// a sheet over a plane at an offset along its normal; only where this wing's roof is the top
// (not inside a wing it runs into), not in the holes (the windows), within x0…x1, t0…t1
// the metal tile (a Monterrey profile): waves 185 mm apart across, 23 mm high, rounded crests;
// the stamped steps 350 mm apart up the slope, 15 mm, facing the eave (the sheet's first step
// at its lower edge); the crests round off down into each step as the tiles' fronts
export const MTILE = { w: 185, s: 350, wave: 23, step: 15 };
const ss = (a, b, v) => { const q = Math.min(1, Math.max(0, (v - a) / (b - a))); return q * q * (3 - 2 * q); };
export function mtileH(x, t) {
  const u = (((x / MM(MTILE.w)) % 1) + 1) % 1, v = (((t / MM(MTILE.s)) % 1) + 1) % 1;
  const c = Math.pow(0.5 + 0.5 * Math.cos(2 * Math.PI * u), 0.75);
  return MM(MTILE.wave) * c * (0.62 + 0.38 * ss(0.02, 0.4, v)) + MM(MTILE.step) * ss(0, 0.055, v) * (1 - 0.22 * v);
}
// its samples: the crests rounded, the step sharp
const MT_U = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9], MT_V = [0, 0.025, 0.055, 0.14, 0.34, 0.6, 0.82];
const gridOf = (k, us) => (a0, a1) => { const out = [a0]; for (let i = Math.floor(a0 / k); i * k < a1; i++) for (const u of us) { const q = (i + u) * k; if (q > a0 + 1e-7 && q < a1 - 1e-7) out.push(q); } out.push(a1); return out; };
export const EAVE = 36;   // (mm: the covering past the eave's line, down the slope)
function sheet(ctx, P, off, dx, dt, prof, uv, x0 = -Infinity, x1 = Infinity, t0 = 0, t1 = Infinity, holes = [], grid = null) {
  const { f, wi, roof, shapes } = ctx;
  // (ov: the bottom row goes past the eave's line by it — the covering over the drip edge, into the gutter; at a hip its corner with it)
  const T0 = t0 <= 1e-6 ? -(ctx.ov || 0) : t0, T1 = Math.min(P.L, t1), lo = Math.min(P.xa(0), P.xa(P.L)), hi = Math.max(P.xb(0), P.xb(P.L));
  const X0 = x0 <= lo + 1e-6 ? Math.min(lo, P.xa(T0)) : x0, X1 = x1 >= hi - 1e-6 ? Math.max(hi, P.xb(T0)) : x1;
  if (X1 - X0 < 1e-6 || T1 - T0 < 1e-6) return null;
  // (the samples along x and t: even, or where the profile asks for them — the steps, the crests)
  const XS = grid ? grid.xs(X0, X1) : null, TS = grid ? grid.ts(T0, T1) : null;
  const nx = XS ? XS.length - 1 : Math.max(1, Math.ceil((X1 - X0) / dx)), nt = TS ? TS.length - 1 : Math.max(1, Math.ceil((T1 - T0) / dt)), pos = [], uvs = [], hide = [], idx = [];
  const { n } = frameOf(f, P);
  for (let j = 0; j <= nt; j++) {
    const t = TS ? TS[j] : Math.min(T1, T0 + j * dt), xa = Math.max(X0, P.xa(t)), xb = Math.min(X1, P.xb(t));
    for (let i = 0; i <= nx; i++) {
      const x = xb < xa ? xa : Math.max(xa, Math.min(xb, XS ? XS[i] : X0 + i * (X1 - X0) / nx));
      const [a, d] = P.at(x, t), y = f.top(a, d), h = off + (prof ? prof(x, t) : 0), w = f.W(a, d, y);
      pos.push(w[0] + n.x * h, w[1] + n.y * h, w[2] + n.z * h);
      uvs.push(...uv(x, t));
      hide.push(xb < xa - 1e-7 || holes.some((q) => x > q[0] && x < q[1] && t > q[2] && t < q[3]) || roofTop(roof, shapes, w[0], w[2], wi) > y + MM(2));
    }
  }
  for (let j = 0; j < nt; j++) for (let i = 0; i < nx; i++) {
    const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
    if ([a, b, c, d].filter((q) => hide[q]).length > 1) continue;
    idx.push(a, b, c, b, d, c);
  }
  if (!idx.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx); g.computeVertexNormals();
  const nn = g.attributes.normal; let up = 0; for (let i = 0; i < nn.count; i += 7) up += nn.getY(i);
  if (up < 0) { for (let k = 0; k < idx.length; k += 3) { const q = idx[k + 1]; idx[k + 1] = idx[k + 2]; idx[k + 2] = q; } g.setIndex(idx); g.computeVertexNormals(); }
  return { g, n };
}

// the valleys: where the slopes of two wings meet (both the top there) → [[p0, p1]…] (world)
export function valleys(roof, shapes) {
  const out = [];
  for (let i = 0; i < shapes.length; i++) for (let j = i + 1; j < shapes.length; j++) {
    const fi = shapes[i], fj = shapes[j];
    // walk a grid over where both are, mark where they are level and both the top
    const pts = [];
    const bb = (f, w) => [f.W(f.lo, -(w.B + f.Oe), 0), f.W(f.hi, -(w.B + f.Oe), 0), f.W(f.lo, w.B + f.Oe, 0), f.W(f.hi, w.B + f.Oe, 0)];
    const ci = bb(fi, roof.wings[i]), cj = bb(fj, roof.wings[j]);
    const x0 = Math.max(Math.min(...ci.map((q) => q[0])), Math.min(...cj.map((q) => q[0]))), x1 = Math.min(Math.max(...ci.map((q) => q[0])), Math.max(...cj.map((q) => q[0])));
    const z0 = Math.max(Math.min(...ci.map((q) => q[2])), Math.min(...cj.map((q) => q[2]))), z1 = Math.min(Math.max(...ci.map((q) => q[2])), Math.max(...cj.map((q) => q[2])));
    if (x1 <= x0 || z1 <= z0) continue;
    const st = MM(60), hgt = (f, x, z) => { const [a, d] = f.L(x, z); return f.inside(a, d) ? f.top(a, d) : -Infinity; };
    for (let x = x0; x <= x1; x += st) for (let z = z0; z <= z1; z += st) {
      const hi = hgt(fi, x, z), hj = hgt(fj, x, z);
      if (!isFinite(hi) || !isFinite(hj) || Math.abs(hi - hj) > st * 0.6 * fi.tn) continue;
      if (roofTop(roof, shapes, x, z) > Math.max(hi, hj) + MM(5)) continue;
      // (a valley: the roof dips there — lower than a little way off on both sides)
      pts.push([x, Math.max(hi, hj), z]);
    }
    if (pts.length < 4) continue;
    // the points lie along straight lines from the inner corner of the eaves up: fit one
    // line per cluster (by direction from the lowest point)
    pts.sort((p, q) => p[1] - q[1]);
    const used = new Set();
    for (let k = 0; k < pts.length; k++) {
      if (used.has(k)) continue;
      const p0 = pts[k], line = [k];
      // the farthest point that keeps the others near the line
      let best = null;
      for (let m = pts.length - 1; m > k; m--) {
        if (used.has(m)) continue;
        const q = pts[m], dx = q[0] - p0[0], dz = q[2] - p0[2], L = Math.hypot(dx, dz);
        if (L < MM(400)) continue;
        const near = pts.map((r, n) => [n, Math.abs((r[0] - p0[0]) * dz - (r[2] - p0[2]) * dx) / L, ((r[0] - p0[0]) * dx + (r[2] - p0[2]) * dz) / L]).filter(([n, off, al]) => !used.has(n) && off < st * 0.8 && al > -st && al < L + st);
        if (near.length >= Math.max(4, L / st * 0.5)) { best = { q, near }; break; }
      }
      if (!best) continue;
      for (const [n] of best.near) used.add(n);
      used.add(k); line.push(0);
      out.push([p0, best.q]);
    }
  }
  return out;
}

const MATS = {};
const mat = (k, make) => MATS[k] || (MATS[k] = make());
// the covering's materials (shared by the roof and the sheets being laid)
// (steel coated with polyester: a paint with a sheen, not bare metal — the zinc and the copper of
// a seamed roof are metal)
function coverMetal(roof) {
  const kind = roof.cover?.kind || 'metal', cc = COVER_COLOURS[kind][roof.cover?.col] || Object.values(COVER_COLOURS[kind])[0];
  const bare = kind === 'seam' && (roof.cover?.col === 'zinc' || roof.cover?.col === 'copper');
  return mat('cov' + kind + (roof.cover?.col || ''), () => new THREE.MeshPhysicalMaterial({ color: kind === 'shingle' ? 0x3a3a3a : cc[1], metalness: bare ? 0.75 : 0.1, roughness: bare ? 0.38 : 0.5, clearcoat: bare ? 0 : 0.25, clearcoatRoughness: 0.4, envMapIntensity: bare ? 1 : 0.55, side: THREE.DoubleSide }));
}
function coverShingle(roof) {
  const cc = COVER_COLOURS.shingle[roof.cover?.col] || Object.values(COVER_COLOURS.shingle)[0];
  return mat('sh' + roof.cover?.col, () => { const T2 = shingleTex(cc[1]); return new THREE.MeshStandardMaterial({ map: T2.map, normalMap: T2.normalMap, normalScale: new THREE.Vector2(1.2, 1.2), roughness: 0.93, envMapIntensity: 0.4, side: THREE.DoubleSide }); });
}

// the roof, built to its stages (live: a stage being laid now — { stage, w, a0, a1 } or
// { stage, all }); wins: the windows in it ({ wi, plane, x, t, key, col })
export function buildPitched(roof, live = null, wins = []) {
  const G = new THREE.Group(), done = { ...(roof.done || {}) };
  if (live?.stage) { const cur = done[live.stage]; done[live.stage] = live.all || cur === true ? true : [...(cur || []), [live.w, live.a0, live.a1, ...(live.key ? [live.key, live.t0 ?? 0, live.t1 ?? Infinity, ...(live.bare ? [true] : [])] : [])]]; }
  if (live?.done) Object.assign(done, live.done);   // (a crew at work: the stages as far as they are now)
  const gab = live?.gable ?? roof.gable ?? null;   // (the gables built up to a height over the plate, model; null — whole)
  const has = (k) => (k === 'cover' && roof.sheets?.length > 0) || (!!done[k] && (done[k] === true || done[k].length));
  const shapes = roof.wings.map((w) => wingShape(roof, w));
  const wood = mat('wood', () => new THREE.MeshStandardMaterial({ map: woodTex(), roughness: 0.85, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));   // (the membrane lies 1 mm over the rafters: they flickered through it)
  const beams = new Beams(), tie = MM(PITCHED.rafterH), rw = MM(PITCHED.rafterW), step = MM(PITCHED.step);
  const kind = roof.cover?.kind || 'metal', cc = COVER_COLOURS[kind][roof.cover?.col] || Object.values(COVER_COLOURS[kind])[0];
  const coff = MM(PITCHED.cb + (kind === 'shingle' ? 22 : PITCHED.batten[0] + 2));
  // (steel coated with polyester: a paint with a sheen, not bare metal — the zinc and the copper of
  // a seamed roof are metal)
  const metalMat = () => coverMetal(roof);
  const add = (m) => { if (m) { m.castShadow = m.receiveShadow = true; G.add(m); } return m; };
  const VL = valleys(roof, shapes);
  roof.wings.forEach((w, wi) => {
    const f = shapes[wi], ctx = { f, wi, roof, shapes }, PL = planes(roof, w, f);
    const under = (a, d) => { const p = f.W(a, d, 0); return roofTop(roof, shapes, p[0], p[2], wi) > f.top(a, d) + MM(5); };   // (inside another wing's roof)
    const holesOf = (P) => wins.filter((q) => q.wi === wi && q.plane === P.key).map((q) => { const [, W1, H1] = RWIN[q.key] || RWIN.s2, [W2, H2] = rwinSpan(q.wtype, W1, H1); return [q.x - MM(W2 / 2 + 75), q.x + MM(W2 / 2 + 75), q.t - MM(H2 / 2 + 60), q.t + MM(H2 / 2 + 80)]; });
    // the wall plate on the middle of the walls (not across where a wing joins on); the masonry under the roof
    if (has('plate')) {
      const ya = roof.y0 + MM(75), ia = w.A - roof.T / 2 + MM(roof.po || 0), ib = w.B - roof.T / 2 + MM(roof.po || 0), pl = MM(PITCHED.plate);   // (po: moved across the walls, mm out)
      for (const s of [-1, 1]) {
        // (a lean-to: on the wall of the house it leans on no plate — a ledger 75 × 200 on anchors
        // against its face, under the rafters' upper ends)
        const abD = f.ab && f.md === (s > 0 ? 0 : 1), abA = f.ab && f.md === (s > 0 ? 2 : 3);
        if (abD) { const d = s * (w.B - MM(38)), y = f.top(0, d) - tie / f.cs - MM(100); beams.add(f.W(-w.A + MM(10), d, y), f.W(w.A - MM(10), d, y), MM(75), MM(200)); }
        else beams.add(f.W(-ia - MM(75), s * ib, ya), f.W(ia + MM(75), s * ib, ya), pl, pl);
        if (abA) { const a = s * (w.A - MM(38)), y = f.top(a, 0) - tie / f.cs - MM(100); beams.add(f.W(a, -w.B + MM(10), y), f.W(a, w.B - MM(10), y), MM(75), MM(200)); }
        else if (f.ends[s < 0 ? 0 : 1] !== 'join') beams.add(f.W(s * ia, -ib + MM(75), ya), f.W(s * ia, ib - MM(75), ya), pl, pl);
      }
      if (gab !== 0) walls(G, roof, w, f, gab);
    }
    // the ceiling joists across the house on the plate, every 600 (not inside another wing)
    const yL = roof.y0 + MM(PITCHED.plate) + MM(100), ib = w.B - roof.T / 2 + MM(roof.po || 0), jA = w.A - roof.T, joistAt = [];
    // (beside each rafter, nailed to it — where the rafters run across the house; else every 600)
    const P0 = PL.find((q) => !q.end && !q.xd);
    if (P0) { const RG = rafterGrid(w, P0); for (let k = 0; k <= RG.n; k++) { const a = RG.x0 + k * RG.step + rw; if (Math.abs(a) <= jA - MM(25)) joistAt.push(a); } }
    else for (let a = -jA + MM(50); a <= jA - MM(50) + 1e-7; a += step) joistAt.push(a);
    const jo = spans(done.joists, 'joists', wi, f);
    if (has('joists')) for (const a of joistAt) { if (under(a, 0) || !inSpans(jo, a)) continue; beams.add(f.W(a, -ib - MM(60), yL), f.W(a, ib + MM(60), yL), rw, MM(200)); }
    // the ridge purlin (as on site): a sill (лежень 150 × 100) along the ridge line on the joists —
    // the load spread over several of them — the posts on it (≤ 3 m apart; one in the middle under
    // a short ridge: a hip roof on a near square plan), braced by struts (подкосы 50 × 150 at 45°)
    // from the sill; the purlin on the posts and on the gables; the rafters rest on it
    if ((has('ridge') || has('frame')) && !f.mono) {
      const [r0, r1] = f.ridgeA, yR = f.ridge - tie / f.cs - MM(100);
      for (const [b0, b1] of runs(r0, r1, (a) => under(a, 0))) if (b1 - b0 > MM(200)) beams.add(f.W(b0, 0, yR), f.W(b1, 0, yR), MM(150), MM(200));
      const in0 = Math.max(r0, -(w.A - roof.T)), in1 = Math.min(r1, w.A - roof.T), posts = [];
      if (in1 - in0 < MM(1200)) { if (f.ends[0] === 'hip' || f.ends[1] === 'hip') posts.push((in0 + in1) / 2); }
      else {
        const n = Math.max(1, Math.ceil((in1 - in0) / MM(3000)));
        for (let i = 0; i <= n; i++) if (!((i === 0 && f.ends[0] !== 'hip') || (i === n && f.ends[1] !== 'hip'))) posts.push(in0 + (in1 - in0) * i / n);   // (a gable / a joined wing carries the end)
      }
      const yJ = yL + MM(100), ySill = yJ + MM(50), yP0 = ySill + MM(50), H = yR - MM(100) - yP0, pw = H > MM(2500) ? MM(150) : MM(100);
      // (beside a joist, nailed to it; a lone post's struts across stand on that joist)
      const jNear = (a) => joistAt.reduce((p, q) => (Math.abs(q - a) < Math.abs(p - a) ? q : p), joistAt[0]);
      const ok = H < MM(150) ? [] : posts.map((a) => (has('joists') && joistAt.length ? jNear(a) + rw / 2 + pw / 2 : a)).filter((a) => !under(a, 0));
      if (ok.length) {
        // the sill: past the end posts by a joist spacing or two, within the walls
        const lim = w.A - roof.T - MM(50), s0 = Math.max(-lim, Math.min(...ok) - MM(900)), s1 = Math.min(lim, Math.max(...ok) + MM(900));
        if (!has('joists')) for (const a of [s0 + MM(100), ...ok, s1 - MM(100)]) beams.add(f.W(a, -ib, yL), f.W(a, ib, yL), MM(100), MM(200));   // (a roof begun before the joists: beams under the sill)
        beams.add(f.W(s0, 0, ySill), f.W(s1, 0, ySill), MM(150), MM(100));
        for (const a of ok) {
          beams.add(f.W(a, 0, yP0), f.W(a, 0, yR - MM(100)), pw, pw);
          // the struts at 45°: along the ridge from the sill up to the post; a lone post (a tent of
          // a hip roof on a near square plan) across too — on the joist beside it, nailed to its side
          const sr = Math.min(MM(1000), H * 0.45);
          if (sr < MM(300)) continue;
          for (const da of [1, -1]) { const ea = a + da * (sr + pw / 2); if (Math.abs(ea) <= lim) beams.add(f.W(ea, 0, yP0), f.W(a + da * pw / 2, 0, yP0 + sr), MM(50), MM(150)); }
          if (ok.length === 1 && has('joists') && joistAt.length) {
            const aj = a - pw / 2 - rw / 2;
            for (const dd of [1, -1]) { const ed = dd * (sr + pw / 2 + MM(75)); if (Math.abs(ed) < ib - MM(100)) beams.add(f.W(aj, ed, yJ), f.W(aj, dd * MM(75), yJ + sr + MM(75)), MM(50), MM(150)); }
          }
        }
      }
    }
    const fr = spans(done.frame, 'frame', wi, f);
    // the rafters on each plane, every 600 along it (a jack stops at the hip; under another
    // wing's roof — none; round a window — cut, with a header and a sill across)
    const rafterLines = (P, sp) => {
      const out = [], hs = holesOf(P), RG = rafterGrid(w, P);
      for (let k = 0; k <= RG.n; k++) {
        const x = RG.x0 + k * RG.step;
        if (x < P.xa(0) + rw * 0.5 - 1e-7 || x > P.xb(0) - rw * 0.5 + 1e-7) continue;
        let t1 = P.L; while (t1 > 0 && (x < P.xa(t1) - 1e-7 || x > P.xb(t1) + 1e-7)) t1 -= MM(40);
        if (t1 < MM(200)) continue;
        for (const [sx0, sx1, st0, st1] of planeSpans(P, sp, f)) {
          if (x < sx0 || x > sx1) continue;
          const a0 = Math.max(0, st0), a1 = Math.min(t1, st1);
          for (const [q0, q1] of runs(a0, a1, (t) => { const [a, d] = P.at(x, t); return under(a, d) || hs.some((h) => x > h[0] - rw && x < h[1] + rw && t > h[2] && t < h[3]); })) if (q1 - q0 > MM(150)) out.push([x, q0, q1]);
        }
      }
      return out;
    };
    if (fr.length) {
      const [r0, r1] = f.ridgeA;
      void r0; void r1;
      for (const P of PL) {
        const F = frameOf(f, P);
        for (const [x, t0, t1] of rafterLines(P, fr)) beams.add(F.pt(x, t0, -tie / 2).toArray(), F.pt(x, t1, -tie / 2).toArray(), rw, tie);
        // the headers round the windows
        for (const h of holesOf(P)) for (const t of [h[2], h[3]]) beams.add(F.pt(h[0] - rw, t, -tie / 2).toArray(), F.pt(h[1] + rw, t, -tie / 2).toArray(), rw, tie);
      }
      if (!f.mono) {
        const yt = roof.y0 + MM(PITCHED.plate) + f.R * f.tn * 0.62, dt = f.R * 0.38;
        for (let a = f.lo + rw, k = 0; a <= f.hi - rw; a += step, k++) if (k % 2 === 0 && inSpans(fr, a) && Math.abs(a) <= w.A - roof.T && !under(a, 0) && f.top(a, dt) - tie / f.cs > yt + MM(80)) beams.add(f.W(a + rw, -dt, yt), f.W(a + rw, dt, yt), rw, MM(150));
      }
    }
    // the hip rafters (диагональные): first of the frame, from the ends of the ridge to the corners —
    // the jack rafters rest on them (a roof framed before they came: where its rafters reach the end)
    {
      const Le = w.B + f.Oe;
      for (const k of [0, 1]) if (f.ends[k] === 'hip' && (has('hips') || (fr.length && inSpans(fr, k ? f.hi - MM(100) : f.lo + MM(100))))) {
        const sa = k ? 1 : -1, Ae = w.A + f.Oe - MM(80), mid = (a, d) => f.top(a, d) - tie / 2 / f.cs;
        for (const sd of [-1, 1]) { if (Array.isArray(done.hips) && !done.hips.includes(k * 2 + (sd > 0 ? 1 : 0))) continue; const a0 = sa * Ae, d0 = sd * (Le - MM(80)); beams.add(f.W(a0, d0, mid(a0, d0)), f.W(sa * (f.Ra - f.R), 0, mid(sa * (f.Ra - f.R), 0) + tie * 0.3), rw * 1.6, tie); }
      }
    }
    // the membrane, the battens, the covering over what is done
    const mb = spans(done.memb, 'memb', wi, f), bt = spans(done.battens, 'battens', wi, f), cv = spans(done.cover, 'cover', wi, f);
    for (const P of PL) {
      const hs = holesOf(P), F = frameOf(f, P);
      // (the membrane in rolls 1.5 m wide along the eave, each over the one under it by 150)
      for (const [x0, x1, t0, t1] of planeSpans(P, mb, f)) for (const [u0, u1] of membRows(P, t0, t1)) add(membSheet(roof, wi, f, P, [x0, x1, u0, u1], wins, shapes));
      // (its staples, till the next roll covers them; the whole of it laid — the top row's, till the battens; those of a roll going on are its job's)
      if (done.battens !== true) for (const q of mb) {
        if (q[5] || (q[2] != null && q[2] !== P.key)) continue; const on = q[2] == null ? planeSpans(P, [q], f).map(([a, b]) => [a, b, membRows(P).at(-1)[0], P.L]) : [[q[0], q[1], q[3] ?? 0, q[4] ?? Infinity]];
        for (const [a, b, t0, t1] of on) add(stapleMesh(F, stapleSpots(roof, wi, f, P, [a, b, t0, t1], wins, shapes).filter(([x, t]) => !mb.some((v) => v !== q && v[2] === P.key && v[3] > t0 && v[3] <= t && x >= v[0] && x <= v[1])), q[2] == null ? 0 : t0));
      }
      if (bt.length) {
        const cb = MM(PITCHED.cb);
        for (const [x, t0, t1] of rafterLines(P, bt)) beams.add(F.pt(x, t0, cb / 2).toArray(), F.pt(x, t1, cb / 2).toArray(), cb, cb, F.n);
        if (kind === 'shingle') for (const [x0, x1, t0, t1] of planeSpans(P, bt, f)) { const r = sheet(ctx, P, MM(PITCHED.cb + 9), MM(250), MM(250), null, (x, t) => [x / MM(2500), t / MM(1250)], x0, x1, t0, t1, hs); if (r) add(new THREE.Mesh(r.g, mat('osb', () => new THREE.MeshStandardMaterial({ map: osbTex(), roughness: 0.85 })))); }
        else {
          const st = MM(kind === 'seam' ? 300 : 350), [btt, bw] = PITCHED.batten.map(MM);
          for (const [s0, s1, u0, u1] of planeSpans(P, bt, f)) for (let t = MM(60); t < P.L - MM(80); t += st) {
            if (t < u0 || t > u1) continue;
            const xa = Math.max(s0, P.xa(t)), xb = Math.min(s1, P.xb(t)); if (xb - xa < MM(80)) continue;
            for (const [c0, c1] of runs(xa, xb, (x) => { const [a, d] = P.at(x, t); return under(a, d) || hs.some((h) => x > h[0] && x < h[1] && t > h[2] && t < h[3]); })) {
              if (c1 - c0 < MM(80)) continue;
              beams.add(F.pt(c0, t, cb + btt / 2).toArray(), F.pt(c1, t, cb + btt / 2).toArray(), bw, btt, F.n);
            }
          }
        }
      }
      // (the stretches laid along the wing, and the pieces laid by hand on this plane)
      const cx = { ...ctx, ov: MM(EAVE) }, own = (roof.sheets || []).filter((q) => q[0] === wi && q[1] === P.key).map((q) => coverSlot(roof, P, q[2], q[3]));
      for (const [x0, x1, t0, t1] of [...planeSpans(P, cv, f), ...own]) {
        if (kind === 'metal') {
          const r = sheet(cx, P, coff, 0, 0, mtileH, (x, t) => [x / MM(1000), t / MM(1000)], x0, x1, t0, t1, hs, { xs: gridOf(MM(MTILE.w), MT_U), ts: gridOf(MM(MTILE.s), MT_V) });
          if (!r) continue;
          add(sheetOf(new THREE.Mesh(r.g, metalMat())));
          // the roofing screws with their washers (in the colour): in every other wave's trough just over
          // each step — into the batten under it
          const sc = [], xs0 = Math.max(x0, Math.min(P.xa(0), P.xa(P.L))), xs1 = Math.min(x1, Math.max(P.xb(0), P.xb(P.L)));
          for (let t = (Math.ceil(Math.max(0, t0) / MM(MTILE.s)) + 0.1) * MM(MTILE.s); t < Math.min(P.L, t1) - MM(100); t += MM(MTILE.s)) {
            for (let k = Math.ceil(xs0 / MM(MTILE.w * 2) - 0.25); (2 * k + 0.5) * MM(MTILE.w) < xs1; k++) {
              const x = (2 * k + 0.5) * MM(MTILE.w);   // (a trough: half a wave from a crest)
              if (x < P.xa(t) + MM(80) || x > P.xb(t) - MM(80) || x < x0 || x > x1) continue;
              const [a, d] = P.at(x, t); if (under(a, d) || hs.some((q) => x > q[0] - MM(60) && x < q[1] + MM(60) && t > q[2] - MM(60) && t < q[3] + MM(60))) continue;
              sc.push(F.pt(x, t, coff + mtileH(x, t) + MM(3)));
            }
          }
          if (sc.length) {
            const geo = mat('screwGeo', () => new THREE.CylinderGeometry(MM(7), MM(7.5), MM(6), 10)), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), F.n), M = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1);
            const im = new THREE.InstancedMesh(geo, metalMat(), sc.length); sc.forEach((p, i) => im.setMatrixAt(i, M.compose(p, q, one))); add(im);
          }
        } else if (kind === 'seam') {
          const r = sheet(cx, P, coff, MM(100), MM(150), null, (x, t) => [x / MM(1000), t / MM(1000)], x0, x1, t0, t1, hs); if (!r) continue;
          add(sheetOf(new THREE.Mesh(r.g, metalMat())));
          const rib = new Beams(), rh = MM(25), xs0 = Math.max(x0, Math.min(P.xa(0), P.xa(P.L))), xs1 = Math.min(x1, Math.max(P.xb(0), P.xb(P.L)));
          for (let x = Math.ceil((xs0 - f.lo) / MM(500)) * MM(500) + f.lo; x < xs1; x += MM(500)) {
            let tt1 = Math.min(P.L, t1); while (tt1 > 0 && (x < P.xa(tt1) || x > P.xb(tt1))) tt1 -= MM(50);
            for (const [q0, q1] of runs(t0 <= 1e-6 ? -MM(EAVE) : t0, tt1, (t) => { const [a, d] = P.at(x, t); return under(a, d) || hs.some((h) => x > h[0] && x < h[1] && t > h[2] && t < h[3]); })) {
              if (q1 - q0 <= MM(100) || x < P.xa(q0) || x > P.xb(q0)) continue;
              rib.add(F.pt(x, q0, coff + rh / 2).toArray(), F.pt(x, q1, coff + rh / 2).toArray(), MM(10), rh, F.n);
            }
          }
          add(rib.mesh(metalMat()));
        } else {
          const r = sheet(cx, P, coff, MM(250), MM(286), null, (x, t) => [x / MM(2000), t / MM(572)], x0, x1, t0, t1, hs);
          if (r) add(sheetOf(new THREE.Mesh(r.g, coverShingle(roof))));
        }
      }
      // the windows in this plane
      for (const q of wins.filter((q2) => q2.wi === wi && q2.plane === P.key)) G.add(slopeWindow(F, q, coff, has('cover'), kind));
    }
    if (done.battens === true || has('cover') || has('trim')) drips(G, roof, f, wi, shapes, PL, kind, cc, coff);
    if (has('trim')) trims(G, roof, w, f, wi, shapes, PL, kind, cc, coff, metalMat);
    if (has('gutter')) gutters(G, roof, w, f, wi, shapes, PL, kind, cc, coff, metalMat);
  });
  if (VL.length) {
    const vb = new Beams(), vf = new Beams();
    for (const [p, q] of VL) {
      if (has('frame') || has('hips')) vb.add([p[0], p[1] - tie * 0.6, p[2]], [q[0], q[1] - tie * 0.6, q[2]], rw * 2, tie);
      if (has('cover')) vf.add([p[0], p[1] + coff + MM(25), p[2]], [q[0], q[1] + coff + MM(25), q[2]], MM(300), MM(4));
    }
    add(vb.mesh(wood)); add(vf.mesh(kind === 'shingle' ? mat('valSh', () => new THREE.MeshStandardMaterial({ color: 0x3a3a3a, roughness: 0.8 })) : metalMat()));
  }
  add(beams.mesh(wood));
  G.userData.shapes = shapes;
  return G;
}

// The covering laid by hand, piece by piece: the places of the pieces on a plane — across it by
// the width a piece covers, from the plane's edge; up it in rows of equal pieces from the eave (a
// metal tile sheet up to 13 steps of 350, ending on a step; a seamed panel up to 6 m; soft shingles
// a bundle's worth — seven rows of 143, a metre). The piece there is cut to the plane (a hip, the
// ridge, a valley under another wing's roof, a roof window) when it is made.
export function coverRows(roof, P) {
  const kind = roof.cover?.kind || 'metal', W = MM(PITCHED.sheet[kind]);
  const LEN = kind === 'metal' ? MM(MTILE.s * 13) : kind === 'seam' ? MM(6000) : MM(143 * 7), n = Math.max(1, Math.ceil(P.L / LEN - 1e-6));
  const rowL = kind === 'metal' ? Math.ceil(P.L / n / MM(MTILE.s) - 1e-6) * MM(MTILE.s) : kind === 'shingle' ? LEN : P.L / n;
  const X0 = Math.min(P.xa(0), P.xa(P.L)), X1 = Math.max(P.xb(0), P.xb(P.L));
  return { W, rowL, ni: Math.max(1, Math.ceil((X1 - X0) / W - 1e-6)), nj: Math.max(1, Math.ceil(P.L / rowL - 1e-6)), X0, X1 };
}
export function coverSlot(roof, P, i, j) { const R = coverRows(roof, P); return [R.X0 + i * R.W, Math.min(R.X1, R.X0 + (i + 1) * R.W), j * R.rowL, Math.min(P.L, (j + 1) * R.rowL)]; }
export function coverSlotAt(roof, P, x, t) { const R = coverRows(roof, P); return [Math.max(0, Math.min(R.ni - 1, Math.floor((x - R.X0) / R.W))), Math.max(0, Math.min(R.nj - 1, Math.floor(t / R.rowL)))]; }
// the places with something of the plane in them (not past a hip, not all under another wing's roof)
// → [[wi, key, i, j]…]
export function coverSlots(roof) {
  const shapes = roof.wings.map((w) => wingShape(roof, w)), out = [];
  roof.wings.forEach((w, wi) => {
    const f = shapes[wi];
    for (const P of planes(roof, w, f)) {
      const R = coverRows(roof, P);
      for (let j = 0; j < R.nj; j++) for (let i = 0; i < R.ni; i++) {
        const [xa, xb, ta, tb] = coverSlot(roof, P, i, j);
        let any = false;
        for (let k = 0; k <= 4 && !any; k++) for (let m = 0; m <= 4 && !any; m++) {
          const t = ta + (tb - ta) * (k + 0.5) / 5.5, x = xa + (xb - xa) * (m + 0.5) / 5.5;
          if (x < P.xa(t) || x > P.xb(t)) continue;
          const [a, d] = P.at(x, t), q = f.W(a, d, 0);
          if (roofTop(roof, shapes, q[0], q[2], wi) <= f.top(a, d) + MM(2)) any = true;
        }
        if (any) out.push([wi, P.key, i, j]);
      }
    }
  });
  return out;
}

// one piece of the covering as it is laid (a sheet of metal tile, a seamed panel, a row of
// shingles): plane key of wing wi, x0…x1, t0…t1 — a mesh in place, its normal (for the carry)
export function coverPiece(roof, wi, key, x0, x1, t0, t1, wins = []) {
  const shapes = roof.wings.map((w) => wingShape(roof, w)), f = shapes[wi], w = roof.wings[wi], P = planes(roof, w, f).find((q) => q.key === key);
  if (!P) return null;
  const kind = roof.cover?.kind || 'metal', coff = MM(PITCHED.cb + (kind === 'shingle' ? 22 : PITCHED.batten[0] + 2)), ctx = { f, wi, roof, shapes };
  const hs = wins.filter((q) => q.wi === wi && q.plane === P.key).map((q) => { const [, W1, H1] = RWIN[q.key] || RWIN.s2, [W2, H2] = rwinSpan(q.wtype, W1, H1); return [q.x - MM(W2 / 2 + 75), q.x + MM(W2 / 2 + 75), q.t - MM(H2 / 2 + 60), q.t + MM(H2 / 2 + 80)]; });
  const cx = { ...ctx, ov: MM(EAVE) };
  const r = kind === 'metal' ? sheet(cx, P, coff, 0, 0, mtileH, (x, t) => [x / MM(1000), t / MM(1000)], x0, x1, t0, t1, hs, { xs: gridOf(MM(MTILE.w), MT_U), ts: gridOf(MM(MTILE.s), MT_V) })
    : kind === 'seam' ? sheet(cx, P, coff, MM(100), MM(150), null, (x, t) => [x / MM(1000), t / MM(1000)], x0, x1, t0, t1, hs)
    : sheet(cx, P, coff, MM(250), MM(143), null, (x, t) => [x / MM(2000), t / MM(572)], x0, x1, t0, t1, hs);
  if (!r) return null;
  const m = new THREE.Mesh(r.g, kind === 'shingle' ? coverShingle(roof) : coverMetal(roof)); m.castShadow = m.receiveShadow = true;
  return { mesh: m, n: frameOf(f, P).n, P, f };
}

// the masonry under the roof: each outer wall of the wing (not where it joins another) built up
// to the underside of the rafters where they stand clear of the wall plate — the gables, on a
// mono-pitch roof its high wall and the slopes of its ends
// the gables (and the high walls of a mono-pitch roof) of a roof with its wall plate on: the
// line of their tops along the outer face — [[x, y, z]…] each (the facade goes up to them)
export function gableWalls(roof) {
  const out = [];
  roof.wings.forEach((w) => {
    const f = wingShape(roof, w), T = roof.T, y0 = roof.y0, ub = (a, d) => Math.max(y0, f.top(a, d) - MM(PITCHED.rafterH) / f.cs - MM(5));
    const faces = [];
    for (const k of [0, 1]) if (f.ends[k] !== 'join' && !(f.ab && f.md === (k ? 2 : 3))) { const s = k ? 1 : -1; faces.push({ q0: -w.B, q1: w.B, at: (q, e) => [s * (w.A - e), q] }); }
    for (const s of [-1, 1]) if (!(f.ab && f.md === (s > 0 ? 0 : 1))) faces.push({ q0: -w.A, q1: w.A, at: (q, e) => [q, s * (w.B - e)] });
    for (const F of faces) {
      const N = 32, pts = [];
      for (let k = 0; k <= N; k++) { const q = F.q0 + (F.q1 - F.q0) * k / N, [a, d] = F.at(q, T / 2), [ao, do_] = F.at(q, 0); pts.push(f.W(ao, do_, ub(a, d))); }
      if (Math.max(...pts.map((p) => p[1])) < y0 + MM(PITCHED.plate) + MM(150)) continue;
      out.push(pts);
    }
  });
  return out;
}
function walls(G, roof, w, f, gab = null) {
  const tim = !!roof.timber;   // (over timber walls: a frame clad in boards set upright, from the top course up)
  // (the blocks in running bond: two courses to the texture, the upper one shifted half a block — the
  // vertical joints of a course over the middle of the blocks under it, as laid)
  const gm = tim ? mat('gableT', () => { const m = woodMats().joist.clone(); m.side = THREE.DoubleSide; return m; }) : mat('gable', () => {
    // (the same look as the walls under it, blocks, joints and glue: aacLook.js)
    const m = aacLook(new THREE.MeshStandardMaterial({ map: aeratedTexture(false), roughness: 0.95, side: THREE.DoubleSide, defines: { STANDARD: '', AAC_SHEET: 1 } })); return m;
  });
  const T = roof.T, y0 = roof.y0 + (tim ? MM(PITCHED.plate + 24) : 0), ub = (a, d) => Math.max(y0, f.top(a, d) - MM(PITCHED.rafterH) / f.cs - MM(5));
  const faces = [];
  // (not the wall of the house a lean-to leans on: it is there already, higher)
  for (const k of [0, 1]) if (f.ends[k] !== 'join' && !(f.ab && f.md === (k ? 2 : 3))) { const s = k ? 1 : -1; faces.push({ q0: -w.B, q1: w.B, at: (q, e) => [s * (w.A - e), q] }); }
  for (const s of [-1, 1]) if (!(f.ab && f.md === (s > 0 ? 0 : 1))) faces.push({ q0: -w.A, q1: w.A, at: (q, e) => [q, s * (w.B - e)] });
  for (const F of faces) {
    const N = 16, top = [];
    for (let k = 0; k <= N; k++) { const q = F.q0 + (F.q1 - F.q0) * k / N, [a, d] = F.at(q, T / 2); top.push([q, ub(a, d)]); }
    if (Math.max(...top.map(([, y]) => y)) < roof.y0 + MM(PITCHED.plate) + MM(150)) continue;   // (only where it stands clear: a gable, a high wall)
    if (gab != null) for (const q of top) q[1] = Math.min(q[1], roof.y0 + gab);
    const shp = new THREE.Shape([new THREE.Vector2(F.q0, y0), new THREE.Vector2(F.q1, y0), ...top.reverse().map(([q, y]) => new THREE.Vector2(q, y))]);
    const g = new THREE.ExtrudeGeometry(shp, { depth: T, bevelEnabled: false }), pos = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < pos.count; i++) { const q = pos.getX(i), y = pos.getY(i), e = pos.getZ(i) - (tim ? MM(22) : 0), [a, d] = F.at(q, e); if (tim) uv.setXY(i, (y - y0) / MM(1890), (q - F.q0) / MM(1890)); else uv.setXY(i, (q + e) / MM(603), (y - y0) / MM(506)); pos.setXYZ(i, ...f.W(a, d, y)); }
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, gm); m.castShadow = m.receiveShadow = true; m.name = 'gable'; G.add(m);
    if (!tim) continue;
    // (the boards 145, as the photo's are, 22 out from the timber's face, a dark joint between them; under them a sloped board that throws the water off the top course)
    const yt = y0 - MM(24), P = [], quad = (A, B, C, D) => { for (const v of [A, B, C, A, C, D]) P.push(...v); }, at = (q, e, y) => { const [a, d] = F.at(q, e); return f.W(a, d, y); }, yAt = (q) => { const [a, d] = F.at(q, 0); let y = ub(a, d); if (gab != null) y = Math.min(y, roof.y0 + gab); return y; };
    for (let q = F.q0 + MM(1890 / 13); q < F.q1 - MM(40); q += MM(1890 / 13)) { const y = Math.min(yAt(q - MM(2)), yAt(q + MM(2))); if (y > y0 + MM(5)) quad(at(q - MM(2), -MM(22.4), y0), at(q + MM(2), -MM(22.4), y0), at(q + MM(2), -MM(22.4), y), at(q - MM(2), -MM(22.4), y)); }
    const put = (V, mt, nm) => { const h = new THREE.BufferGeometry(); h.setAttribute('position', new THREE.Float32BufferAttribute(V, 3)); if (nm === 'gable-drip') { const n = V.length / 3, u = new Float32Array(n * 2); for (let i = 0; i < n; i++) u.set([Math.hypot(V[i * 3], V[i * 3 + 2]) / MM(1890), V[i * 3 + 1] / MM(1890) * 1 + 0.03], i * 2); h.setAttribute('uv', new THREE.BufferAttribute(u, 2)); } h.computeVertexNormals(); const o = new THREE.Mesh(h, mt); o.receiveShadow = true; o.castShadow = nm === 'gable-drip'; o.name = nm; G.add(o); };
    put(P, mat('gableJ', () => new THREE.MeshStandardMaterial({ color: 0x2a1c10, roughness: 1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })), 'gable-joints');
    P.length = 0; const R = [[30, 27], [-50, 10], [-50, -12], [0, 1], [30, 1]].map(([e, y]) => [MM(e), yt + MM(y)]); R.forEach(([e, y], i) => { const [e1, y1] = R[(i + 1) % R.length]; quad(at(F.q0, e, y), at(F.q1, e, y), at(F.q1, e1, y1), at(F.q0, e1, y1)); }); for (const q of [F.q0, F.q1]) for (let i = 1; i + 1 < R.length; i++) P.push(...at(q, ...R[0]), ...at(q, ...R[i]), ...at(q, ...R[i + 1])); put([...P], gm, 'gable-drip');
  }
}

// the end of a boxed eave at a verge: a board in the plane of the barge board (x = xe), from u0
// (out, past the fascia) to u1 (in, along dIn — level) and from yb up to the barge board's underside
function boxEnd(F, xe, t, dIn, u0, u1, yb, yTop, m) {
  const E = F.pt(xe, t), ex = F.ex.clone().setY(0).normalize(), th = MM(28);
  const shp = new THREE.Shape([new THREE.Vector2(u0, yb), new THREE.Vector2(u1, yb), new THREE.Vector2(u1, Math.max(yb + MM(5), yTop(u1))), new THREE.Vector2(u0, Math.max(yb + MM(5), yTop(u0)))]);
  const g = new THREE.ExtrudeGeometry(shp, { depth: th, bevelEnabled: false }), pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) { const u = pos.getX(i), y = pos.getY(i), z = pos.getZ(i) - th / 2; pos.setXYZ(i, E.x + dIn.x * u + ex.x * z, y, E.z + dIn.z * u + ex.z * z); }
  g.computeVertexNormals();
  const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; return o;
}
// the drip edge (капельник) along every eave, nailed on the battens before the first sheet, its flange under the covering: down before the fascia
// into the gutter, a lip out at its foot — the battens' ends and the membrane's edge not to be seen between the covering and the gutter (the owner's
// picture, 443). The covering's edge stands 20 and more past it at any pitch (EAVE), short of the gutter's middle.
export const dripOut = (f, coff) => Math.max(MM(31), coff * Math.sin(f.al) - MM(6));
function drips(G, roof, f, wi, shapes, PL, kind, cc, coff) {
  const sa = Math.sin(f.al), ca = Math.cos(f.al), pos = [], quad = (a, b, c, d) => { for (const q of [a, b, c, b, d, c]) pos.push(q.x, q.y, q.z); };
  const vis = (a, d) => { const p = f.W(a, d, 0); return roofTop(roof, shapes, p[0], p[2], wi) <= f.top(a, d) + MM(5); };
  for (const P of PL) {
    const F = frameOf(f, P), hor = F.et.clone().setY(0).normalize().negate(), out = dripOut(f, coff), o0 = coff - MM(1), tE = (o0 * sa - out) / ca, yE = tE * sa + o0 * ca, yB = coff * ca - MM(67);
    // (each point: how far out of the edge line, how high over it)
    const prof = [[o0 * sa - MM(150) * ca, MM(150) * sa + o0 * ca], [out, yE], [out, yB], [out + MM(8), yB - MM(8)]];
    for (const [x0, x1] of runs(P.xa(0), P.xb(0), (x) => { const [a, d] = P.at(x, 0); return !vis(a, d); })) {
      if (x1 - x0 < MM(100)) continue; const e0 = x0 <= P.xa(0) + 1e-6, e1 = x1 >= P.xb(0) - 1e-6, xm = (x0 + x1) / 2, at = (x, [o, y]) => F.pt(xm, 0).addScaledVector(F.ex, x - xm).addScaledVector(hor, o).add(new THREE.Vector3(0, y, 0)), xl = (o) => (e0 ? P.xa(-o / ca) : x0), xr = (o) => (e1 ? P.xb(-o / ca) : x1);
      for (let i = 0; i + 1 < prof.length; i++) quad(at(xl(prof[i][0]), prof[i]), at(xr(prof[i][0]), prof[i]), at(xl(prof[i + 1][0]), prof[i + 1]), at(xr(prof[i + 1][0]), prof[i + 1]));
    }
  }
  if (!pos.length) return;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat('drip' + kind + roof.cover?.col, () => new THREE.MeshStandardMaterial({ color: kind === 'shingle' ? 0x6b4a33 : cc[1], roughness: 0.6, metalness: 0.2, side: THREE.DoubleSide }))); m.name = 'drip-edge'; m.castShadow = m.receiveShadow = true; G.add(m);
}
function trims(G, roof, w, f, wi, shapes, PL, kind, cc, coff, metalMat) {
  const tm = kind === 'shingle' ? mat('trimSh' + roof.cover.col, () => new THREE.MeshStandardMaterial({ color: new THREE.Color(cc[1][0]).multiplyScalar(0.8), roughness: 0.9 })) : metalMat();
  const capR = MM(kind === 'shingle' ? 70 : 110), tie = MM(PITCHED.rafterH), Le = w.B + f.Oe;
  const cap = (p0, p1) => {
    const a = new THREE.Vector3(...p0), b = new THREE.Vector3(...p1), L = a.distanceTo(b); if (L < 1e-6) return;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(capR, capR, L, 16), tm);
    m.position.copy(a).add(b).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); m.castShadow = true; G.add(m);
  };
  const lift = coff / f.cs + MM(20) - capR * 0.55;
  const vis = (a, d) => { const p = f.W(a, d, 0); return roofTop(roof, shapes, p[0], p[2], wi) <= f.top(a, d) + MM(5); };
  if (!f.mono) {
    let [r0, r1] = f.ridgeA; while (r0 < r1 && !vis(r0, 0)) r0 += MM(50); while (r1 > r0 && !vis(r1, 0)) r1 -= MM(50);
    cap(f.W(r0, 0, f.ridge + lift), f.W(r1, 0, f.ridge + lift));
    for (const k of [0, 1]) if (f.ends[k] === 'hip') for (const sd of [-1, 1]) { const sa = k ? 1 : -1, a0 = sa * (w.A + f.Oe), d0 = sd * Le; cap(f.W(a0, d0, f.top(a0, d0) + lift), f.W(sa * (f.Ra - f.R), 0, f.ridge + lift)); }
  }
  const fas = new Beams(), sof = new Beams(), fh = tie / f.cs + MM(50);
  const trimM = mat('fascia' + kind + roof.cover.col, () => new THREE.MeshStandardMaterial({ color: kind === 'shingle' ? 0x6b4a33 : cc[1], roughness: 0.6, metalness: 0.2 }));
  const sa = Math.sin(f.al), ca = Math.cos(f.al), Og = f.Og, endM = mat('fasciaDS' + kind + roof.cover.col, () => { const c = trimM.clone(); c.side = THREE.DoubleSide; return c; });
  for (const P of PL) {
    const F = frameOf(f, P), hidden = (x, t) => { const [a, d] = P.at(x, t); return !vis(a, d); };
    const up = F.et.clone().setY(0).normalize();   // (level, up the slope: the eave is the other way)
    // the eave: the fascia just outside the rafters' ends (their top corners at the edge), the
    // soffit under the overhang from it back to the wall
    const ov = f.Oe, ts = ov / 2 / f.cs, oE = up.clone().multiplyScalar(-MM(14));
    for (const [x0, x1] of runs(P.xa(0), P.xb(0), (x) => hidden(x, 0))) {
      if (x1 - x0 < MM(100)) continue;
      const e0 = F.pt(x0, 0).add(oE), e1 = F.pt(x1, 0).add(oE), yy = e0.y - fh / 2 + MM(20);
      fas.add([e0.x, yy, e0.z], [e1.x, yy, e1.z], MM(25), fh);
      const s0 = F.pt(x0, ts), s1 = F.pt(x1, ts); sof.add([s0.x, yy - fh / 2 + MM(6), s0.z], [s1.x, yy - fh / 2 + MM(6), s1.z], ov, MM(10));
    }
    // the high edge of a mono-pitch roof: the board outside the rafters' ends (their bottom corners
    // stand out past the edge), from over the covering down below them; the soffit under it
    if (P.hiEdge) {
      const ovH = P.xd ? Og : f.Oe, o = up.clone().multiplyScalar(tie * sa + MM(16));
      const h0 = F.pt(P.xa(P.L), P.L).add(o), h1 = F.pt(P.xb(P.L), P.L).add(o), yT = h0.y + coff / ca + MM(15), yB = h0.y - tie * ca - MM(30);
      fas.add([h0.x, (yT + yB) / 2, h0.z], [h1.x, (yT + yB) / 2, h1.z], MM(30), yT - yB);
      const wS = ovH + tie * sa + MM(16), b = up.clone().multiplyScalar(-wS / 2);
      sof.add([h0.x + b.x, yB + MM(6), h0.z + b.z], [h1.x + b.x, yB + MM(6), h1.z + b.z], wS, MM(10));
    }
    // the verges up the gable's edges: the barge board down past the rafters' depth, the soffit
    // under the overhang (sloping with the roof) from it back to the gable wall
    for (const [side, kindE] of [[0, P.ea], [1, P.eb]]) {
      if (kindE !== 'gable' || P.end) continue;
      const xe = side ? P.xb(0) : P.xa(0), sx = side ? -1 : 1, top = coff + MM(40), bot = -tie - MM(15);
      for (const [t0, t1] of runs(0, P.L, (t) => hidden(xe, t))) if (t1 - t0 > MM(200)) {
        fas.add(F.pt(xe, t0, (top + bot) / 2).toArray(), F.pt(xe, t1, (top + bot) / 2).toArray(), MM(30), top - bot, F.n);
        sof.add(F.pt(xe + sx * Og / 2, t0, -tie - MM(5)).toArray(), F.pt(xe + sx * Og / 2, t1, -tie - MM(5)).toArray(), Og, MM(10), F.n);
        // the corners closed: under the barge board's end, from the fascia's face back past the
        // overhang, down to the soffit (a box end) — the ends of the boards no longer show
        if (t0 < MM(1)) { const E = F.pt(xe, 0); G.add(boxEnd(F, xe, 0, up, -MM(27), f.Oe + MM(5), E.y + MM(20) - fh, (u) => F.pt(xe, u / f.cs, bot + MM(10)).y, endM)); }
        if (P.hiEdge && t1 > P.L - MM(1)) { const H = F.pt(xe, P.L), ovH = P.xd ? Og : f.Oe; G.add(boxEnd(F, xe, P.L, up.clone().negate(), -(tie * sa + MM(31)), ovH + MM(5), H.y - tie * ca - MM(30), (u) => F.pt(xe, P.L - u / f.cs, bot + MM(10)).y, endM)); }
      }
    }
  }
  // a lean-to against the house: the abutment flashing (планка примыкания) — its leg 150 mm on the
  // covering, its leg 150 mm up the wall, the top edge turned into a chase cut in the wall
  // (штроба) and sealed; under the covering the inner apron (нижний фартук) to the same line
  if (f.ab) for (const P of PL) {
    const F = frameOf(f, P), up = F.et.clone().setY(0).normalize(), Y = new THREE.Vector3(0, 1, 0);
    const xa = P.xa(P.L), xb = P.xb(P.L), lay = MM(150), tl = Math.max(0, P.L - lay);
    fas.add(F.pt(xa, (tl + P.L) / 2, coff + MM(24)).toArray(), F.pt(xb, (tl + P.L) / 2, coff + MM(24)).toArray(), lay, MM(1.5), F.n);
    const E0 = F.pt(xa, P.L, coff + MM(24)).addScaledVector(up, MM(13)), E1 = F.pt(xb, P.L, coff + MM(24)).addScaledVector(up, MM(13));
    const yb = Math.max(E0.y, E1.y) - MM(10);
    fas.add([E0.x, yb + MM(75), E0.z], [E1.x, yb + MM(75), E1.z], MM(1.5), MM(150), Y);
    const seal = new Beams(); seal.add([E0.x + up.x * MM(4), yb + MM(152), E0.z + up.z * MM(4)], [E1.x + up.x * MM(4), yb + MM(152), E1.z + up.z * MM(4)], MM(10), MM(8), Y);
    const sm = seal.mesh(mat('sealant', () => new THREE.MeshStandardMaterial({ color: 0x1f2022, roughness: 0.55 }))); if (sm) G.add(sm);
  }
  const m1 = fas.mesh(trimM); if (m1) G.add(m1);
  const m2 = sof.mesh(mat('sof', () => new THREE.MeshStandardMaterial({ color: 0xe8e6e0, roughness: 0.6 }))); if (m2) G.add(m2);
}

// the gutters along the eaves and how the water comes down from them (roof.gut { kind, col }):
//   round  – a half-round gutter 125 on hooks, round downpipes 90 in clamps down the walls,
//   square – a box gutter 125 × 85, rectangular downpipes 100 × 75,
//   chain  – a rain chain of links hung from the outlet, the water running down it,
//   cups   – a rain chain of cups (each one spills into the next);
// a downpipe kicks out over a stormwater inlet (a square grate), a chain hangs into a drain
// bowl of pebbles (the stormwater inlet under it). In the rain the water runs out of them.
function gutters(G, roof, w, f, wi, shapes, PL, kind, cc, coff, metalMat) {
  const gt = roof.gut || {}, typ = GUTTERS[gt.kind] ? gt.kind : 'round', GC = GUTTER_COLOURS[gt.col];
  const gm = GC ? mat('gut' + gt.col, () => new THREE.MeshStandardMaterial({ color: GC[1], metalness: GC[2] ? 0.85 : 0.25, roughness: GC[2] ? 0.32 : 0.42, side: THREE.DoubleSide }))
    : kind === 'shingle' ? mat('gutSh', () => new THREE.MeshStandardMaterial({ color: 0x5a3b28, metalness: 0.3, roughness: 0.5, side: THREE.DoubleSide })) : metalMat();
  const vis = (a, d) => { const p = f.W(a, d, 0); return roofTop(roof, shapes, p[0], p[2], wi) <= f.top(a, d) + MM(5); };
  const up = new THREE.Vector3(0, 1, 0), ground = roof.g ?? roof.y0 - MM(3000), gAt = (p) => GROUND.at?.(p.x, p.z) ?? ground, sq = typ === 'square', chain = typ === 'chain' || typ === 'cups';
  const depth = sq ? MM(85) : MM(62), prof = sq ? [[-MM(62), MM(6)], [-MM(62), -MM(85)], [MM(56), -MM(85)], [MM(72), MM(12)], [MM(80), MM(12)]] : gutterRound(MM(62));
  const pipes = new Beams(), hooks = new Beams(), tubes = [], links = [], drains = [], streams = [];
  // the runs along the eaves (each plane's, where it is the roof's edge): its axis line (the top of
  // the gutter on its middle), the way out from the wall
  const RUNS = [];
  for (const P of PL) {
    const F = frameOf(f, P), out = F.et.clone().setY(0).normalize().negate();
    for (const [x0, x1] of runs(P.xa(0), P.xb(0), (x) => { const [a, d] = P.at(x, 0); return !vis(a, d); })) {
      if (x1 - x0 < MM(300)) continue;
      const lip = (x) => F.pt(x, 0, coff).addScaledVector(out, MM(50)).addScaledVector(up, -MM(55));
      const c0 = lip(x0), c1 = lip(x1);
      RUNS.push({ P, out, lip, x0, x1, c0, c1, m: [0, 0], cap: [true, true], pipe: [false, false] });
    }
  }
  // the corners: two runs whose ends come together (round a hip corner — at the same height) meet on
  // the crossing of their axes, mitred (a corner piece); the downpipe of the corner on one of them
  const xz = (v) => new THREE.Vector2(v.x, v.z);
  for (let a = 0; a < RUNS.length; a++) for (let b = a + 1; b < RUNS.length; b++) for (const ea of [0, 1]) for (const eb of [0, 1]) {
    const A = RUNS[a], B = RUNS[b], pa = ea ? A.c1 : A.c0, pb = eb ? B.c1 : B.c0;
    if (pa.distanceTo(pb) > MM(400) || Math.abs(pa.y - pb.y) > MM(30)) continue;
    const da = xz(A.c1).sub(xz(A.c0)).normalize(), db = xz(B.c1).sub(xz(B.c0)).normalize(), den = da.x * db.y - da.y * db.x;
    if (Math.abs(den) < 0.2) continue;
    const pA = xz(A.c0), pB = xz(B.c0), t = ((pB.x - pA.x) * db.y - (pB.y - pA.y) * db.x) / den, X = pA.clone().addScaledVector(da, t);
    const y = (pa.y + pb.y) / 2, P3 = new THREE.Vector3(X.x, y, X.y);
    // (the mitre: half the turn; convex — the outer edge the longer)
    const dirA = ea ? da : da.clone().negate(), dirB = eb ? db : db.clone().negate(), turn = Math.acos(Math.max(-1, Math.min(1, -dirA.dot(dirB)))), k = Math.tan(Math.max(0, Math.PI - turn) / 2);
    const conv = new THREE.Vector2(B.out.x, B.out.z).dot(dirA) > 0 ? 1 : -1;
    if (ea) A.c1 = P3.clone(); else A.c0 = P3.clone();
    if (eb) B.c1 = P3.clone(); else B.c0 = P3.clone();
    A.m[ea] = k * conv; B.m[eb] = k * conv; A.cap[ea] = false; B.cap[eb] = false;
    // one downpipe for the corner: on the longer of the two
    const LA = A.c0.distanceTo(A.c1), LB = B.c0.distanceTo(B.c1);
    if (LA >= LB) A.pipe[ea] = true; else B.pipe[eb] = true;
  }
  for (const R of RUNS) {
    // (an end at a gable — no corner: the outlet near it, an end cap)
    for (const e of [0, 1]) if (R.cap[e]) R.pipe[e] = true;
    const { out, c0, c1 } = R, along = c1.clone().sub(c0).normalize(), side = new THREE.Vector3().crossVectors(along, up).normalize();
    const sgn = side.dot(out) > 0 ? 1 : -1;   // (the profile's +s: out, away from the wall)
    G.add(trough(c0, c1, prof.map(([q, y]) => [q * sgn, y]), gm, R.m.map((m) => m * sgn), R.cap));
    const L = c0.distanceTo(c1), at = (s) => c0.clone().addScaledVector(along, s);
    // the hooks under it every 600
    for (let s = MM(150); s < L - MM(100); s += MM(600)) {
      const c = at(s);
      for (let i = 0; i + 1 < prof.length; i++) {
        const pa = c.clone().addScaledVector(side, prof[i][0] * sgn * 1.04).addScaledVector(up, prof[i][1] - MM(3)), pb = c.clone().addScaledVector(side, prof[i + 1][0] * sgn * 1.04).addScaledVector(up, prof[i + 1][1] - MM(3));
        hooks.add(pa.toArray(), pb.toArray(), MM(4), MM(25), along);
      }
      const back = c.clone().addScaledVector(out, -MM(62)).addScaledVector(up, MM(6));
      hooks.add(back.toArray(), back.clone().addScaledVector(out, -MM(40)).addScaledVector(up, MM(30)).toArray(), MM(25), MM(4));
    }
    // where the water comes down: one outlet a corner, one near a free end; a run over 10 m one more in the middle
    const outs = [];
    if (R.pipe[0]) outs.push(MM(sq ? 260 : 240));
    if (R.pipe[1]) outs.push(L - MM(sq ? 260 : 240));
    if (L > MM(10000)) outs.push(L / 2);
    for (const s of outs) {
      const c = at(s), bot = c.clone().addScaledVector(up, -depth);
      // the outlet (воронка) under the gutter
      if (sq) { pipes.add(bot.toArray(), bot.clone().addScaledVector(up, -MM(70)).toArray(), MM(110), MM(85), out); }
      else tubes.push(cone(bot, MM(52), MM(46), MM(70)));
      if (chain) {
        const top = bot.clone().addScaledVector(up, -MM(70)), g0 = gAt(top);
        const end = new THREE.Vector3(top.x, g0 + MM(70), top.z);
        if (typ === 'chain') for (let y = top.y, k = 0; y > end.y + MM(20); y -= MM(42), k++) links.push([top.x, y - MM(21), top.z, k % 2]);
        else for (let y = top.y; y > end.y + MM(60); y -= MM(118)) links.push([top.x, y - MM(40), top.z, 2]);
        drains.push(end.clone().setY(g0));
        streams.push([top, end, MM(typ === 'chain' ? 17 : 10)]);
        continue;
      }
      // the downpipe: down from the outlet, two 45° bends back to the wall, down the wall (clamps),
      // a 45° bend out at the foot over the inlet / the channel
      const top = bot.clone().addScaledVector(up, -MM(70));
      const back = Math.max(0, f.Oe - MM(110)), wallP = top.clone().addScaledVector(out, -back).setY(top.y - MM(100) - back);
      const inl = wallP.clone().addScaledVector(out, MM(330)), gk = gAt(inl);
      const foot = wallP.clone().setY(gk + MM(300)), kick = foot.clone().addScaledVector(out, MM(200)).setY(gk + MM(100));
      const p0 = top.clone().setY(top.y - MM(100));
      const path = [top, p0, wallP, foot, kick];
      for (let i = 0; i + 1 < path.length; i++) {
        if (sq) { const dd = path[i + 1].clone().sub(path[i]).normalize(), lat = new THREE.Vector3().crossVectors(out, up).normalize(); pipes.add(path[i].toArray(), path[i + 1].toArray(), MM(100), MM(75), new THREE.Vector3().crossVectors(lat, dd)); }
        else tubes.push(tube(path[i], path[i + 1], MM(45)));
      }
      // (the bends: a sleeve over each joint)
      for (let i = 1; i + 1 < path.length; i++) {
        if (sq) pipes.add(path[i].clone().addScaledVector(up, -MM(40)).toArray(), path[i].clone().addScaledVector(up, MM(40)).toArray(), MM(106), MM(81), out);
        else tubes.push(new THREE.SphereGeometry(MM(47), 12, 8).translate(path[i].x, path[i].y, path[i].z));
      }
      // the clamps to the wall every 1.5 m
      for (let y = wallP.y - MM(300); y > foot.y + MM(200); y -= MM(1500)) {
        const cp = wallP.clone().setY(y);
        if (sq) pipes.add(cp.clone().setY(y - MM(15)).toArray(), cp.clone().setY(y + MM(15)).toArray(), MM(108), MM(83), out);
        else tubes.push(tube(cp.clone().setY(y - MM(15)), cp.clone().setY(y + MM(15)), MM(50)));
        pipes.add(cp.toArray(), cp.clone().addScaledVector(out, -MM(70)).toArray(), MM(6), MM(20));
      }
      // (the stormwater inlet under the kick)
      const ch = kick.clone().addScaledVector(out, MM(60)).setY(gk);
      drains.push({ ch, out, n: GROUND.normal?.(ch.x, ch.z) || up.clone() });
      streams.push([kick.clone().addScaledVector(out, MM(30)), ch.clone().setY(gk + MM(15)), MM(20)]);
    }
  }
  const m = pipes.mesh(gm); if (m) G.add(m);
  const hm = hooks.mesh(gm); if (hm) G.add(hm);
  if (tubes.length) { const tm = new THREE.Mesh(mergeGeometries(tubes.map((g) => (g.index ? g.toNonIndexed() : g))), gm); tm.castShadow = true; G.add(tm); }
  // the chains (one instanced mesh of links / of cups)
  if (links.length) {
    const cupsOn = typ === 'cups', geo = cupsOn ? cupGeo() : new THREE.TorusGeometry(MM(13), MM(3.2), 5, 12).scale(1, 1.7, 1);
    const im = new THREE.InstancedMesh(geo, gm, links.length), q = new THREE.Quaternion(), M4 = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1);
    links.forEach(([x, y, z, k], i) => { q.setFromAxisAngle(up, k === 1 ? Math.PI / 2 : 0); im.setMatrixAt(i, M4.compose(new THREE.Vector3(x, y, z), q, one)); });
    im.castShadow = true; G.add(im);
    if (cupsOn) {   // the links between the cups
      const lk = new THREE.InstancedMesh(new THREE.TorusGeometry(MM(9), MM(2.4), 4, 10).scale(1, 2.2, 1), gm, links.length);
      links.forEach(([x, y, z], i) => lk.setMatrixAt(i, M4.compose(new THREE.Vector3(x, y + MM(62), z), q.identity(), one)));
      G.add(lk);
    }
  }
  // the drains: a bowl of pebbles under a chain, a concrete channel under a downpipe
  const conc = mat('drainC', () => new THREE.MeshStandardMaterial({ color: 0x8e8c86, roughness: 0.9 }));
  const peb = mat('drainP', () => { const T = gravelTex(); return new THREE.MeshStandardMaterial({ map: T.map, normalMap: T.normalMap, color: 0x8f8a84, roughness: 0.85 }); });
  for (const d of drains) {
    if (d.isVector3) {
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(MM(230), MM(240), MM(90), 20, 1, true), conc); ring.position.set(d.x, d.y + MM(45), d.z);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(MM(235), MM(14), 5, 20).rotateX(Math.PI / 2), conc); rim.position.set(d.x, d.y + MM(90), d.z);
      const bed = new THREE.Mesh(new THREE.CircleGeometry(MM(228), 20).rotateX(-Math.PI / 2), peb); bed.position.set(d.x, d.y + MM(70), d.z);
      for (const o of [ring, rim, bed]) { o.castShadow = o.receiveShadow = true; G.add(o); }
    } else {
      // a stormwater inlet 300 × 300: the frame flush with the surface, the grate bars, dark below;
      // set square to the surface there (on a slope it leans with it)
      const { ch, out, n } = d, yaw = Math.atan2(-out.z, out.x), grp = new THREE.Group(), S3 = MM(300), fr = MM(28);
      const steel = mat('grateS', () => new THREE.MeshStandardMaterial({ color: 0x2c2e31, metalness: 0.7, roughness: 0.45 })), dark = mat('grateD', () => new THREE.MeshStandardMaterial({ color: 0x0d0d0d, roughness: 1 }));
      const box = (w, h, d2, x, y, z, m) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d2), m); b.position.set(x, y, z); b.castShadow = b.receiveShadow = true; grp.add(b); };
      for (const s of [-1, 1]) { box(S3, MM(24), fr, 0, MM(2), s * (S3 - fr) / 2, conc); box(fr, MM(24), S3 - 2 * fr, s * (S3 - fr) / 2, MM(2), 0, conc); }
      for (let k = -4; k <= 4; k++) box(MM(8), MM(14), S3 - 2 * fr, k * MM(26), MM(6), 0, steel);
      box(S3 - 2 * fr, MM(10), MM(8), 0, MM(6), 0, steel);
      box(S3 - 2 * fr, MM(2), S3 - 2 * fr, 0, -MM(60), 0, dark);
      grp.position.copy(ch);
      grp.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n.clone().normalize()).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw));
      G.add(grp);
    }
  }
  // the water: streaks running down (a texture scrolled), as thick as the rain is hard
  if (streams.length) {
    const wm = waterMat();
    for (const [a, b, r] of streams) {
      const st = new THREE.Mesh(tube(a, b, r, 6), wm); st.renderOrder = 2;
      st.onBeforeRender = () => { wm.opacity = 0.45 * WATER.rain; wm.map.offset.y = (performance.now() / 700) % 1; };
      G.add(st);
    }
  }
}
export const GUTTERS = { round: 'Круглый', square: 'Прямоугольный', chain: 'Цепь', cups: 'Цепь с чашами' };
export const GUTTER_COLOURS = { white: ['Белый', 0xecebe6], brown: ['Коричневый', 0x4b3326], graphite: ['Графит', 0x3d4145], red: ['Вишня', 0x5b1f26], zinc: ['Оцинковка', 0xb9bec1, true], copper: ['Медь', 0xb36b3d, true] };
// the profile of a half-round gutter (s across, y up from its top edge): the bead rolled at the outer lip
function gutterRound(r) {
  const pts = [[-r, MM(6)]];
  for (let i = 0; i <= 12; i++) { const th = Math.PI * (1 - i / 12); pts.push([Math.cos(th) * r, -Math.sin(th) * r]); }
  for (let i = 0; i <= 5; i++) { const th = Math.PI * (1 - i / 5) - Math.PI / 2; pts.push([r + MM(6) + Math.cos(th) * MM(6), Math.sin(th) * MM(6) + MM(6)]); }
  return pts;
}
// a gutter from c0 to c1 along its profile, the ends closed
// m: at each end, how far a point of the profile goes on along the run per its offset out (a mitre
// at a corner — 0 square); cap: the end closed (a gable end, not a corner)
function trough(c0, c1, prof, material, m = [0, 0], cap = [true, true]) {
  const dir = c1.clone().sub(c0).normalize(), up = new THREE.Vector3(0, 1, 0), side = new THREE.Vector3().crossVectors(dir, up).normalize(), pos = [], idx = [], n = prof.length;
  const at = (c, [q, y], e) => c.clone().addScaledVector(side, q).addScaledVector(up, y).addScaledVector(dir, (e ? 1 : -1) * m[e] * q);
  for (const [e, c] of [[0, c0], [1, c1]]) for (const pr of prof) { const p = at(c, pr, e); pos.push(p.x, p.y, p.z); }
  for (let i = 0; i + 1 < n; i++) idx.push(i, n + i, i + 1, i + 1, n + i, n + i + 1);
  // the end caps: a fan from the middle of the top
  for (const [k, c] of [[0, c0], [1, c1]]) {
    if (!cap[k]) continue;
    const mid = c.clone().addScaledVector(up, Math.min(...prof.map((q) => q[1])) * 0.25), base = pos.length / 3; pos.push(mid.x, mid.y, mid.z);
    for (let i = 0; i + 1 < n; i++) idx.push(base, k * n + i, k * n + i + 1);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const mm = new THREE.Mesh(g, material); mm.castShadow = mm.receiveShadow = true;
  return mm;
}
// a round pipe from a to b
function tube(a, b, r, seg = 10) {
  const d = b.clone().sub(a), L = d.length(), g = new THREE.CylinderGeometry(r, r, Math.max(L, 1e-6), seg, 1, true);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  return g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}
// the outlet funnel: from the bottom of the gutter (r0) down to the pipe (r1)
function cone(top, r0, r1, h) { return new THREE.CylinderGeometry(r0, r1, h, 12, 1, true).translate(top.x, top.y - h / 2, top.z); }
// a cup of a rain chain: a bell, open at the top, a hole in the bottom (the water falls through)
function cupGeo() {
  const pts = [[MM(14), MM(-34)], [MM(24), MM(-36)], [MM(34), MM(-28)], [MM(40), MM(-8)], [MM(43), MM(14)], [MM(46), MM(30)], [MM(48), MM(32)], [MM(44), MM(30)], [MM(40), MM(12)], [MM(36), MM(-8)], [MM(30), MM(-24)], [MM(22), MM(-30)], [MM(14), MM(-30)]];
  return new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 14);
}
let _water = null;
function waterMat() {
  if (_water) return _water;
  const cv = canvas(32, 128), g = cv.getContext('2d');
  g.fillStyle = 'rgb(120,138,150)'; g.fillRect(0, 0, 32, 128);
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(225,238,248,${0.15 + Math.random() * 0.35})`; g.fillRect(Math.random() * 32, Math.random() * 128, 1 + Math.random() * 2, 8 + Math.random() * 30); }
  const t = asTex(cv); t.repeat.set(1, 3);
  return (_water = new THREE.MeshStandardMaterial({ map: t, color: 0xdde8f0, transparent: true, opacity: 0, roughness: 0.08, metalness: 0.1, depthWrite: false }));
}

// a window in a slope (the model in roofWindows.js): x across the slope, y up it, z out of it,
// standing on the covering (or on the battens / counter-battens while there is none)
const _bx = new THREE.Vector3(), _bm = new THREE.Matrix4();
function slopeWindow(F, q, coff, covered, kind) {
  const lift = covered ? { metal: 35, seam: 4, shingle: 3 }[kind] || 0 : 0;
  const [, Wm, Hm] = RWIN[q.key] || RWIN.s2, grp = buildRoofWindow(q, Wm, Hm, (RWIN_COLOURS[q.col] || RWIN_COLOURS.graphite)[1], false, lift);
  const o = F.pt(q.x, q.t, covered ? coff + MM(lift) : MM(30)), up = F.pt(q.x, q.t + 1e-3, 0).sub(F.pt(q.x, q.t, 0)).normalize();
  _bx.crossVectors(up, F.n).normalize();
  _bm.makeBasis(_bx, up, F.n).setPosition(o); grp.applyMatrix4(_bm);
  grp.traverse((m) => { if (m.isMesh) m.userData.rwin = q.id ?? null; });   // (a tap on it: the window, not the roof)
  return grp;
}
// a window on a flat roof: on a kerb 150 high, the membrane turned up it
export function flatWindow(q) {
  const [, Wm, Hm] = RWIN[q.key] || RWIN.s2, inner = buildRoofWindow(q, Wm, Hm, (RWIN_COLOURS[q.col] || RWIN_COLOURS.graphite)[1], true), grp = new THREE.Group();
  inner.rotation.x = -Math.PI / 2; grp.add(inner);
  grp.position.set(q.x, q.y, q.z); grp.rotation.y = q.yaw || 0;
  return grp;
}
