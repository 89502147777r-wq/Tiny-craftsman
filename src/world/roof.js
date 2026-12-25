import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MODEL_SCALE } from '../config.js';
import { plan, toWorld, toFrame, snapS, beltContains } from '../tools/belt.js';
import { boxOf } from '../tools/freeBrick.js';
import { mats as winMats } from './windows.js';
import { printLogo } from './brandPrint.js';

// A flat roof (плоская кровля) on a floor slab, laid piece by piece as on site:
//   vap  – the vapour barrier: rolls 1,5 m wide rolled out by hand, 100 mm overlaps,
//   xps  – the insulation: XPS boards 1200 × 600 × 150, staggered, cut at the parapet,
//   wedge– the tapered boards 1000 × 1000: the slope, 2 % to the drain,
//   mem  – the PVC membrane: rolls 2,05 m, 80 mm overlaps welded; once the field is closed
//          it is turned up the parapet 300 mm and the drain goes in,
//   cop  – the coping on the parapet: 2 m pieces, cut at the ends,
//   grav – the ballast: gravel spread by hand,
//   green– or a green roof (extensive, as the FLL guideline has it) spread by hand: a root barrier over the
//          membrane, the drainage board (HDPE cups 25), the filter fleece, the substrate 80 (crushed brick and
//          pumice), sedum mats 30; 500 mm along the parapet and round the drain no plants — a gravel strip
//          (the fire break, the drain kept clear), an aluminium edge profile between the two.
// Each layer goes only where the one under it is. The roof's plan: the slab's cells not
// under the parapet (the masonry laid on the slab).
//   roof { slab, mem (colour), cop (colour), vap: [[s0,t0,s1,t1]…], xps: […], wedge: […],
//          memS: […], copS: [[x0,z0,x1,z1,y,w]…], grav: [cell…], drain: [s,t], deck: [cell…] }
//   deck – a terrace's stone tiles on pedestals (over the membrane, the tiles level)
const S = 1 / 1000 / MODEL_SCALE, MM = (v) => v * S;
export const ROOF = { pedestal: 30, green: 135, greenFree: 500, vap: 1, xps: 150, minWedge: 20, slope: 0.02, mem: 2, upstand: 300, gravel: 50, vapW: 1500, vapLap: 100, memW: 2050, memLap: 80, xpsL: 1200, xpsW: 600, wedgeL: 1000, copL: 2000 };
export const ROOF_LAYERS = [
  ['vap', 'Пароизоляция'], ['xps', 'Утеплитель XPS'], ['wedge', 'Клин 2 %'], ['mem', 'Мембрана'], ['cop', 'Отлив'], ['grav', 'Гравий'], ['green', 'Зелёная кровля'],
];
export const MEM_COLOURS = { grey: ['Светло-серая', '#a1a4a6'], graphite: ['Графит', '#3d4044'], white: ['Белая', '#e8e9e5'] };
export const COP_COLOURS = {
  zinc: ['Оцинковка', 0xb9bdc1, 0.9], ral7016: ['Антрацит', 0x383e42, 0.45], ral7024: ['Графит', 0x474a50, 0.45], ral9003: ['Белый', 0xeceeea, 0.3],
  ral8017: ['Шоколад', 0x45322e, 0.45], ral9005: ['Чёрный', 0x101113, 0.45], copper: ['Медь', 0xb87345, 0.95],
};

// ---- textures: drawn on a canvas, a normal map from the same height --------------------------
const TEX = {};
// a photo texture of assets/textures/<folder>/<file> (repeating)
const PHOTO = {};
function photo(folder, file, srgb = false) {
  const key = folder + '/' + file;
  if (PHOTO[key]) return PHOTO[key];
  const t = new THREE.TextureLoader().load(`assets/textures/${folder ? folder + '/' : ''}${file}`);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return (PHOTO[key] = t);
}
let seed = 1; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
// (a canvas the textures are drawn on: kept in memory, not on the GPU — they are read back pixel by
// pixel (the normal maps, the baked relief), a read off the GPU stalls it each time)
// the curing film's boards-weights drawn on each roof record's film (id → count): the stack it goes to holds as many
export const CURE_BOARDS = new Map();
export function canvas(n, m = n) { const cv = document.createElement('canvas'); cv.width = n; cv.height = m; const gc = cv.getContext.bind(cv); cv.getContext = (t, o) => gc(t, t === '2d' ? { willReadFrequently: true, ...o } : o); return cv; }
export function asTex(cv, srgb = true) { const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
// a normal map from a height canvas (its red channel)
export function normalOf(hc, k = 2) {
  const n = hc.width, m = hc.height, src = hc.getContext('2d').getImageData(0, 0, n, m).data, out = canvas(n, m), g = out.getContext('2d'), img = g.createImageData(n, m);
  const h = (x, y) => src[(((y + m) % m) * n + ((x + n) % n)) * 4] / 255;
  for (let y = 0; y < m; y++) for (let x = 0; x < n; x++) {
    const dx = (h(x + 1, y) - h(x - 1, y)) * k, dy = (h(x, y + 1) - h(x, y - 1)) * k, l = Math.hypot(dx, dy, 1), i = (y * n + x) * 4;
    img.data[i] = (-dx / l * 0.5 + 0.5) * 255; img.data[i + 1] = (dy / l * 0.5 + 0.5) * 255; img.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return asTex(out, false);
}
function noise(g, n, m, count, size, col) { for (let i = 0; i < count; i++) { g.fillStyle = col(); const r = size * (0.5 + rnd()); g.fillRect(rnd() * n, rnd() * m, r, r); } }

// the vapour barrier: a grey film with wrinkles and the maker's print (1,5 m × 1,5 m)
function vapTex() {
  if (TEX.vap) return TEX.vap;
  const n = 512, c = canvas(n), g = c.getContext('2d'), hc = canvas(n), h = hc.getContext('2d');
  g.fillStyle = '#b8bec4'; g.fillRect(0, 0, n, n);
  h.fillStyle = '#808080'; h.fillRect(0, 0, n, n);
  for (let i = 0; i < 70; i++) {   // wrinkles
    const x = rnd() * n, y = rnd() * n, a = rnd() * 3.14, l = 30 + rnd() * 120, w = 2 + rnd() * 6;
    h.save(); h.translate(x, y); h.rotate(a); const gr = h.createLinearGradient(0, -w, 0, w); gr.addColorStop(0, '#808080'); gr.addColorStop(0.5, rnd() < 0.5 ? '#b0b0b0' : '#555'); gr.addColorStop(1, '#808080'); h.fillStyle = gr; h.fillRect(-l / 2, -w, l, 2 * w); h.restore();
    g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = 'rgba(255,255,255,0.06)'; g.fillRect(-l / 2, -1, l, 2); g.restore();
  }
  const t = asTex(c); printLogo(c, t, { alpha: 0.45, tint: 'rgb(40,70,120)', w: 120 });   // (the maker's print: the game's logo — no words)
  return (TEX.vap = { map: t, normalMap: normalOf(hc, 3) });
}
// an XPS board 1200 × 600: orange, the fine cells, the stamp, the edges (a shiplap)
function xpsTex() {
  if (TEX.xps) return TEX.xps;
  const n = 512, m = 256, c = canvas(n, m), g = c.getContext('2d'), hc = canvas(n, m), h = hc.getContext('2d');
  g.fillStyle = '#e98a3c'; g.fillRect(0, 0, n, m);
  h.fillStyle = '#909090'; h.fillRect(0, 0, n, m);
  noise(g, n, m, 9000, 1.6, () => `rgba(${rnd() < 0.5 ? '255,210,160' : '160,75,20'},${0.08 + rnd() * 0.1})`);
  noise(h, n, m, 9000, 1.6, () => (rnd() < 0.5 ? '#9a9a9a' : '#858585'));
  // the skin of the board: faint lines along it
  for (let y = 0; y < m; y += 3) { g.fillStyle = `rgba(255,255,255,${rnd() * 0.04})`; g.fillRect(0, y, n, 1); }
  // the stamp
  g.fillStyle = 'rgba(70,40,120,0.55)'; g.font = 'bold 22px sans-serif'; g.fillText('300 · 150', 30, 88);   // (the maker's stamp: the game's logo over the numbers, printed once the logo is in)
  // the edges: a darker band and a dip in the height (the step of the shiplap)
  g.fillStyle = 'rgba(110,50,10,0.45)'; for (const [x, y, w, hh] of [[0, 0, n, 6], [0, m - 6, n, 6], [0, 0, 6, m], [n - 6, 0, 6, m]]) g.fillRect(x, y, w, hh);
  h.fillStyle = '#404040'; for (const [x, y, w, hh] of [[0, 0, n, 4], [0, m - 4, n, 4], [0, 0, 4, m], [n - 4, 0, 4, m]]) h.fillRect(x, y, w, hh);
  const tx = asTex(c); printLogo(c, tx, { alpha: 0.6, tint: 'rgb(70,40,120)', w: 170, dx: 2000, dy: 2000, y0: 52 });
  return (TEX.xps = { map: tx, normalMap: normalOf(hc, 2) });
}
// a tapered board 1000 × 1000: light grey beads of EPS, the arrow of its fall
function wedgeTex() {
  if (TEX.wedge) return TEX.wedge;
  const n = 384, c = canvas(n), g = c.getContext('2d'), hc = canvas(n), h = hc.getContext('2d');
  g.fillStyle = '#dcdcd6'; g.fillRect(0, 0, n, n); h.fillStyle = '#808080'; h.fillRect(0, 0, n, n);
  for (let i = 0; i < 2600; i++) { const x = rnd() * n, y = rnd() * n, r = 3 + rnd() * 3; g.strokeStyle = `rgba(150,150,140,${0.25 + rnd() * 0.25})`; g.beginPath(); g.arc(x, y, r, 0, 6.3); g.stroke(); h.fillStyle = '#9a9a9a'; h.beginPath(); h.arc(x, y, r * 0.8, 0, 6.3); h.fill(); }
  g.strokeStyle = 'rgba(60,60,60,0.6)'; g.lineWidth = 3; g.strokeRect(1.5, 1.5, n - 3, n - 3);
  g.fillStyle = 'rgba(200,40,40,0.65)'; g.font = 'bold 20px sans-serif'; g.fillText('i = 2 %', n / 2 - 36, n / 2 - 30);
  g.strokeStyle = 'rgba(200,40,40,0.65)'; g.lineWidth = 4; g.beginPath(); g.moveTo(n / 2 - 60, n / 2); g.lineTo(n / 2 + 60, n / 2); g.lineTo(n / 2 + 40, n / 2 - 14); g.moveTo(n / 2 + 60, n / 2); g.lineTo(n / 2 + 40, n / 2 + 14); g.stroke();
  return (TEX.wedge = { map: asTex(c), normalMap: normalOf(hc, 2) });
}
// the membrane: a fine embossed surface (one metre)
function memTex(col) {
  const key = 'mem' + col;
  if (TEX[key]) return TEX[key];
  const n = 256, c = canvas(n), g = c.getContext('2d'), hc = canvas(n), h = hc.getContext('2d');
  g.fillStyle = col; g.fillRect(0, 0, n, n); h.fillStyle = '#808080'; h.fillRect(0, 0, n, n);
  noise(g, n, n, 5000, 1.4, () => `rgba(${rnd() < 0.5 ? '255,255,255' : '0,0,0'},${0.02 + rnd() * 0.03})`);
  for (let y = 0; y < n; y += 4) for (let x = (y / 4) % 2 ? 2 : 0; x < n; x += 4) { h.fillStyle = '#8c8c8c'; h.fillRect(x, y, 2, 2); }
  return (TEX[key] = { map: asTex(c), normalMap: normalOf(hc, 1.2) });
}
// brushed metal for the coping
function metalNormal() {
  if (TEX.metal) return TEX.metal;
  const n = 256, hc = canvas(n), h = hc.getContext('2d');
  h.fillStyle = '#808080'; h.fillRect(0, 0, n, n);
  for (let y = 0; y < n; y++) { h.fillStyle = `rgb(${120 + rnd() * 20 | 0},0,0)`; h.fillRect(0, y, n, 1); }
  return (TEX.metal = normalOf(hc, 0.6));
}
// sedum mats: tight rosettes of a few kinds (green, olive, the red of the autumn, a yellow in bloom), a
// little bare substrate between — drawn with their height for the normal map
export function sedumTex() {
  if (TEX.sedum) return TEX.sedum;
  const n = 512, cv = canvas(n), g = cv.getContext('2d'), hc = canvas(n), h = hc.getContext('2d');
  g.fillStyle = '#7a6a58'; g.fillRect(0, 0, n, n); h.fillStyle = '#202020'; h.fillRect(0, 0, n, n);
  // (the substrate: crushed brick and pumice — rust-red and light crumbs)
  for (let k = 0; k < 2600; k++) { g.fillStyle = rnd() < 0.6 ? `hsl(${14 + rnd() * 12},${45 + rnd() * 20}%,${32 + rnd() * 14}%)` : `hsl(40,10%,${62 + rnd() * 18}%)`; g.fillRect(rnd() * n, rnd() * n, 1 + rnd() * 2.5, 1 + rnd() * 2.5); }
  const kinds = [[96, 58, 34, 0.42], [82, 48, 30, 0.22], [12, 55, 36, 0.14], [70, 40, 46, 0.12], [52, 70, 52, 0.06]];   // (hue, sat, light, share)
  for (let k = 0; k < 4200; k++) {
    let u = rnd(), q = kinds[0]; for (const c of kinds) { if ((u -= c[3]) <= 0) { q = c; break; } }
    const x = rnd() * n, y = rnd() * n, r = 3 + rnd() * 6;
    for (const dx of [-n, 0, n]) for (const dy of [-n, 0, n]) {
      const X = x + dx, Y = y + dy; if (X < -12 || Y < -12 || X > n + 12 || Y > n + 12) continue;
      // (a rosette: its leaves round a centre, lighter where they face up)
      for (let l = 0; l < 7; l++) {
        const a = l / 7 * Math.PI * 2 + rnd(), lx = X + Math.cos(a) * r * 0.55, ly = Y + Math.sin(a) * r * 0.55;
        g.fillStyle = `hsl(${q[0] + rnd() * 10 - 5},${q[1]}%,${q[2] + rnd() * 10 - 4}%)`; g.beginPath(); g.ellipse(lx, ly, r * 0.5, r * 0.3, a, 0, Math.PI * 2); g.fill();
        h.fillStyle = `rgb(${150 + rnd() * 80 | 0},0,0)`; h.beginPath(); h.ellipse(lx, ly, r * 0.5, r * 0.3, a, 0, Math.PI * 2); h.fill();
      }
      g.fillStyle = `hsl(${q[0]},${q[1] + 8}%,${q[2] + 12}%)`; g.beginPath(); g.arc(X, Y, r * 0.25, 0, Math.PI * 2); g.fill();
    }
  }
  return (TEX.sedum = { map: asTex(cv), normalMap: normalOf(hc, 3) });
}
let GRAVEL = null;
export function gravelTex() {
  if (GRAVEL) return GRAVEL;
  const L = new THREE.TextureLoader(), set = (t, srgb) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
  GRAVEL = { map: set(L.load('assets/textures/gravel_floor_02/diff.jpg'), true), normalMap: set(L.load('assets/textures/gravel_floor_02/nor_gl.jpg'), false) };
  return GRAVEL;
}

// ---- the roof's plan -----------------------------------------------------------------------
// the units standing on the slab (the parapet)
export function onSlab(units, b) {
  const top0 = b.top + b.H;
  return units.filter((u) => u.p && u.s && u.q && u.kind !== 'prop').map(boxOf).filter((x) => x.bot > top0 - MM(5) && x.bot < top0 + MM(60));
}
// { on(i,j), cells, bbox [i0,j0,i1,j1] (cells), blocked } of a slab with what stands on it
// (the ring beams and slabs of the house, for a roof to see its upstands and what is over it — set by the WallView)
let BELTS = () => [];
export const roofBelts = (f) => { BELTS = f; };
export function roofArea(b, units) {
  const P = plan(b), { ni, nj, c } = b, par = onSlab(units, b), blocked = new Uint8Array(ni * nj), top0 = b.top + b.H;
  // a terrace: its concrete upstand (on the slab's own grid — a cast one) is its parapet: the membrane turned up its face (up: its
  // height); and no roof under a slab over it (the box's room on the terrace: indoors)
  const belts = BELTS() || [], ups = belts.filter((q) => q.kind === 'upstand' && q.slab === b.id && q.fill > 0.9 && q.ni === ni && q.nj === nj);
  const over = belts.filter((q) => q.kind === 'slab' && q !== b && q.id !== b.id && q.top > top0 + MM(1500) && q.top < top0 + MM(8000));
  const up = new Float32Array(ni * nj);
  for (const q of ups) { const m = plan(q).mask; for (let k = 0; k < ni * nj; k++) if (m[k]) { blocked[k] = 1; up[k] = Math.max(up[k], q.H / S - 50); } }
  if (over.length) for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) {
    if (!P.mask[j * ni + i]) continue;
    const [x, z] = toWorld(b, (i + 0.5) * c, (j + 0.5) * c);
    if (over.some((q) => beltContains(q, x, z))) blocked[j * ni + i] = 1;
  }
  for (const u of par) {
    const n = Math.ceil(Math.max(u.hl, u.hw) / c) + 1, [s0, t0] = toFrame(b, u.x, u.z), ci = Math.floor(s0 / c), cj = Math.floor(t0 / c);
    for (let j = cj - n; j <= cj + n; j++) for (let i = ci - n; i <= ci + n; i++) {
      if (i < 0 || j < 0 || i >= ni || j >= nj) continue;
      const [x, z] = toWorld(b, (i + 0.5) * c, (j + 0.5) * c), dx = x - u.x, dz = z - u.z;
      if (Math.abs(dx * u.ux + dz * u.uz) < u.hl + c * 0.3 && Math.abs(-dx * u.uz + dz * u.ux) < u.hw + c * 0.3) blocked[j * ni + i] = 1;
    }
  }
  const on = (i, j) => i >= 0 && j >= 0 && i < ni && j < nj && !!P.mask[j * ni + i] && !blocked[j * ni + i];
  let i0 = ni, j0 = nj, i1 = -1, j1 = -1, n = 0;
  for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) if (on(i, j)) { n++; i0 = Math.min(i0, i); j0 = Math.min(j0, j); i1 = Math.max(i1, i + 1); j1 = Math.max(j1, j + 1); }
  return { on, n, bbox: [i0, j0, i1, j1], blocked, par, up, terrace: ups.length > 0 };
}
// the cells a rectangle in the frame covers (their centres in it)
export function cellsOf(b, [s0, t0, s1, t1]) {
  const c = b.c, out = [];
  for (let j = Math.max(0, Math.floor(t0 / c)); j < Math.min(b.nj, Math.ceil(t1 / c)); j++) for (let i = Math.max(0, Math.floor(s0 / c)); i < Math.min(b.ni, Math.ceil(s1 / c)); i++) {
    const cs = (i + 0.5) * c, ct = (j + 0.5) * c;
    if (cs > s0 && cs < s1 && ct > t0 && ct < t1) out.push([i, j]);
  }
  return out;
}
// how a layer covers the roof: a mask of cells
export function coverage(b, rects) {
  const m = new Uint8Array(b.ni * b.nj);
  for (const r of rects || []) for (const [i, j] of cellsOf(b, r)) m[j * b.ni + i] = 1;
  return m;
}
export function done(b, area, rects) {
  const m = coverage(b, rects); let left = 0;
  for (let j = 0; j < b.nj; j++) for (let i = 0; i < b.ni; i++) if (area.on(i, j) && !m[j * b.ni + i]) left++;
  return { left, of: area.n, full: area.n > 0 && left <= area.n * 0.005 };
}
// the drain: the middle of the roof (the cell nearest its centroid) — set with the first wedge
export function drainOf(b, area) {
  let si = 0, sj = 0, n = 0;
  for (let j = 0; j < b.nj; j++) for (let i = 0; i < b.ni; i++) if (area.on(i, j)) { si += i; sj += j; n++; }
  let di = Math.round(si / n), dj = Math.round(sj / n), bd = Infinity;
  if (!area.on(di, dj)) for (let j = 0; j < b.nj; j++) for (let i = 0; i < b.ni; i++) if (area.on(i, j)) { const d = Math.hypot(i - si / n, j - sj / n); if (d < bd) { bd = d; di = i; dj = j; } }
  return [(di + 0.5) * b.c, (dj + 0.5) * b.c];
}
// (a roof parted by parapets across it — a row's sections, 446: a drain in each field; { drain, drains? } for the record)
export function drainsOf(b, area) {
  const { ni, nj } = b, seen = new Uint8Array(ni * nj), out = [];
  for (let k0 = 0; k0 < ni * nj; k0++) { if (seen[k0] || !area.on(k0 % ni, (k0 / ni) | 0)) continue; const F = new Uint8Array(ni * nj), st = [k0]; let n = 0; seen[k0] = 1; while (st.length) { const k = st.pop(), i = k % ni, j = (k - i) / ni; F[k] = 1; n++; for (const [a, c] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) if (area.on(a, c) && !seen[c * ni + a]) { seen[c * ni + a] = 1; st.push(c * ni + a); } } if (n * (b.c / S / 1000) ** 2 > 4) out.push(drainOf(b, { on: (i, j) => i >= 0 && j >= 0 && i < ni && j < nj && !!F[j * ni + i] })); }
  return out.length > 1 ? { drain: out[0], drains: out } : { drain: drainOf(b, area) };
}
// the thickness of the tapered layer at (s, t) of the frame (mm)
export const wedgeAt = (r, s, t) => { let m = Infinity; for (const q of r.drains || [r.drain]) m = Math.min(m, Math.max(Math.abs(s - q[0]), Math.abs(t - q[1]))); return ROOF.minWedge + ROOF.slope * m / S; };

// an older roof (BUILD 88: stage / look): its layers as whole sheets
export function upgrade(r, b, area) {
  if (!r.stage || r.vap) return r;
  const [i0, j0, i1, j1] = area.bbox, c = b.c, all = [[i0 * c, j0 * c, i1 * c, j1 * c]];
  const look = { grey: 'grey', graphite: 'graphite', white: 'white', gravel: 'graphite' }[r.look] || 'grey';
  return { ...r, mem: look, cop: r.look === 'grey' ? 'zinc' : r.look === 'white' ? 'ral9003' : 'ral7016', vap: r.stage >= 1 ? all : [], xps: r.stage >= 2 ? all : [], wedge: r.stage >= 3 ? all : [], memS: r.stage >= 4 ? all : [], copS: r.stage >= 5 ? 'all' : [], grav: r.look === 'gravel' && r.stage >= 5 ? 'all' : [], drain: drainOf(b, area) };
}

// ---- the mesh -------------------------------------------------------------------------------
// live: a piece being laid { layer, rect } (drawn as if laid)
export function buildRoof(b, units, rec, live) {
  const area = roofArea(b, units);
  if (!area.n) return null;
  const r = upgrade(rec, b, area), top0 = b.top + b.H, c = b.c;
  if (!r.drain) Object.assign(r, drainsOf(b, area));
  // (the membrane welded over the whole of it and turned up all round: what is under it is seen from nowhere — not drawn; it glimmered white through it, 446)
  const shut = !live && (r.upS ?? 4) >= 4 && !area.terrace && done(b, area, r.memS).left === 0;
  const L = (k, rk = k) => [...(Array.isArray(r[rk]) ? r[rk] : []), ...(live && live.layer === k && live.rect ? [live.rect] : [])];
  const group = new THREE.Group();
  const W = (s, t, hmm) => { const [x, z] = toWorld(b, ...snapS(b, s, t)); return [x, top0 + MM(hmm), z]; };
  // a rectangle of the frame clipped cell by cell to the roof: quads at height h(s, t)
  const sheet = (rects, hOf, uvOf, lift) => {
    const pos = [], uv = [];
    rects.forEach((rc, k) => {
      for (const [i, j] of cellsOf(b, [rc[0] - c, rc[1] - c, rc[2] + c, rc[3] + c])) {
        if (!area.on(i, j)) continue;
        const a0 = Math.max(rc[0], i * c), a1 = Math.min(rc[2], (i + 1) * c), b0 = Math.max(rc[1], j * c), b1 = Math.min(rc[3], (j + 1) * c);
        if (a1 - a0 < 1e-7 || b1 - b0 < 1e-7) continue;
        const q = [[a0, b0], [a1, b0], [a1, b1], [a0, b1]].map(([s, t]) => [...W(s, t, hOf(s, t) + lift * k), ...uvOf(s, t, rc)]);
        for (const id of [0, 3, 1, 1, 3, 2]) { pos.push(q[id][0], q[id][1], q[id][2]); uv.push(q[id][3], q[id][4]); }
      }
    });
    if (!pos.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    return g;
  };
  const isHole = (i, j) => (b.holes || []).some(([a0, b0, a1, b1]) => i >= a0 && i < a1 && j >= b0 && j < b1);
  const add = (geo, mat, shadow = true) => { if (!geo) return; const m = new THREE.Mesh(geo, mat); m.castShadow = shadow; m.receiveShadow = true; group.add(m); };
  const mmS = (v) => v / S / 1000;   // model → metres (for texture coordinates)
  // the vapour barrier: the strips, each a hair above the last (they overlap)
  // (the curing film over fresh concrete — the realist: clear-milky polyethylene 200 µm, no print, the dark wet concrete seen through
  // it, its creases (a photo's relief — ambientCG Foil003), strips lapped 100; the edges and the laps held down by short boards
  // against the wind — taken off at a week)
  const cure = L('cure');
  if (cure.length) {
    // (the band along a free edge where the upstand's starters stand out of it: left open — the film stops 220 short of the edge)
    const P2 = plan(b), slabAt = (i, j) => i >= 0 && j >= 0 && i < b.ni && j < b.nj && !!P2.mask[j * b.ni + i], kk = Math.ceil(MM(220) / c);
    const nearEdge = (i, j) => { for (let dj = -kk; dj <= kk; dj++) for (let di = -kk; di <= kk; di++) if (!slabAt(i + di, j + dj)) return true; return false; };
    const keep = cure.flatMap((rc) => cellsOf(b, rc).filter(([i, j]) => area.on(i, j) && !nearEdge(i, j)).map(([i, j]) => [i * c, j * c, (i + 1) * c, (j + 1) * c]));
    add(sheet(keep, () => 0.6, (s, t2) => [mmS(s) / 1.2, mmS(t2) / 1.2], 0), new THREE.MeshStandardMaterial({ color: 0xcfd3d4, transparent: true, opacity: 0.22, depthWrite: false, roughness: 0.32, envMapIntensity: 0.35, metalness: 0, normalMap: photo("", "film_nor.jpg"), normalScale: new THREE.Vector2(1.3, 1.3), side: THREE.DoubleSide }), false);
    // (one board on each lap, in its middle, the boards of each strip staggered by half their spacing — the realist)
    const parts = [], yaw = Math.atan2(-b.u[1], b.u[0]);
    cure.forEach((rc, k) => { const t2 = rc[3] - MM(50), s00 = rc[0] + MM(500) + (k % 2) * MM(1400);
      for (let s = s00; s < rc[2] - MM(300); s += MM(2800)) {
        const i = Math.floor(s / c), j = Math.floor(t2 / c); if (!area.on(i, j) || nearEdge(i, j)) continue;
        const p = W(s, t2, 0.6 + 14), g = new THREE.BoxGeometry(MM(1000), MM(25), MM(100)); g.rotateY(yaw + ((Math.round(s / MM(100)) % 3) - 1) * 0.12); g.translate(...p); parts.push(g);
      } });
    CURE_BOARDS.set(r.id, parts.length);   // (as many go to the stack when it is taken off — the realist)
    if (parts.length) add(mergeGeometries(parts, false), new THREE.MeshStandardMaterial({ map: photo('raw_plank_wall', 'diff.jpg', true), normalMap: photo('raw_plank_wall', 'nor_gl.jpg'), roughness: 0.85 }));
  }
  const vap = shut ? [] : L('vap');
  if (vap.length) { const t = vapTex(); add(sheet(vap, () => 0.5, (s, t2) => [mmS(s) / 1.5, mmS(t2) / 1.5], 0.25), new THREE.MeshStandardMaterial({ ...t, roughness: 0.4, metalness: 0.15, side: THREE.DoubleSide }), false); }
  // the boards (XPS, the wedges): boxes, cut to the roof; the top textured per board
  const boards = (rects, base, hTop, tex, size, sheetTop = false) => {
    const parts = [];
    // (a tapered top follows the fall cell by cell: the membrane on it lies on it exactly)
    if (sheetTop) { const g = sheet(rects, hTop, (s, t, rc) => [mmS(s - (rc[4] ?? rc[0])) / size[0], mmS(t - (rc[5] ?? rc[1])) / size[1]], 0); if (g) parts.push(g); }
    for (const rc of rects) {
      const corner = (s, t) => hTop(s, t);
      const [s0, t0, s1, t1] = rc, cs = [[s0, t0], [s1, t0], [s1, t1], [s0, t1]];
      const top = cs.map(([s, t]) => W(s, t, corner(s, t))), bot = cs.map(([s, t]) => W(s, t, base));
      const pos = [], uv = [];
      const ux = ([s, t]) => [mmS(s - (rc[4] ?? s0)) / size[0], mmS(t - (rc[5] ?? t0)) / size[1]];
      // the top
      if (!sheetTop) for (const id of [0, 3, 1, 1, 3, 2]) { pos.push(...top[id]); uv.push(...ux(cs[id])); }
      // the sides (the cut face of a cut board shows the foam)
      for (let k = 0; k < 4; k++) { const k2 = (k + 1) % 4; for (const [p, u] of [[bot[k], [0, 0]], [bot[k2], [1, 0]], [top[k2], [1, 0.12]], [bot[k], [0, 0]], [top[k2], [1, 0.12]], [top[k], [0, 0.12]]]) { pos.push(...p); uv.push(...u); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
      parts.push(g);
    }
    if (parts.length) add(mergeGeometries(parts, false), new THREE.MeshStandardMaterial({ ...tex, roughness: 0.75, side: THREE.DoubleSide }));
  };
  const xps = shut ? [] : L('xps');
  if (xps.length) boards(xps, ROOF.vap, () => ROOF.vap + ROOF.xps, xpsTex(), [ROOF.xpsL / 1000, ROOF.xpsW / 1000]);
  const wedge = shut ? [] : L('wedge'), base = ROOF.vap + ROOF.xps;
  if (wedge.length) boards(wedge, base, (s, t) => base + wedgeAt(r, s, t), wedgeTex(), [1, 1], true);
  // (a separating fleece under the PVC membrane — PVC on polystyrene loses its plasticiser: glass fleece / geotextile 150 g/m², white,
  // rolled ahead of the membrane over the whole roof once the membrane starts — the realist)
  if (!shut && (r.memS?.length || (live && live.layer === 'mem')) && (r.wedge?.length || r.xps?.length)) add(sheet(r.wedge?.length ? r.wedge : r.xps, (s, t2) => (r.wedge?.length ? base + wedgeAt(r, s, t2) : base) + 0.6, (s, t2) => [mmS(s), mmS(t2)], 0), new THREE.MeshStandardMaterial({ color: 0xf1f1ec, roughness: 1, normalMap: photo('', 'film_nor.jpg'), normalScale: new THREE.Vector2(0.25, 0.25), side: THREE.DoubleSide }), false);
  // the membrane: strips over the wedges, the welds along their overlaps
  const memS = L('mem', 'memS'), memDone = done(b, area, r.memS).full, mc = MEM_COLOURS[r.mem] || MEM_COLOURS.grey;
  const top = (s, t) => base + wedgeAt(r, s, t);
  if (memS.length) {
    const t = memTex(mc[1]);
    add(sheet(memS, (s, t2) => top(s, t2) + ROOF.mem, (s, t2) => [mmS(s), mmS(t2)], 0.4), new THREE.MeshStandardMaterial({ ...t, roughness: 0.5, side: THREE.DoubleSide }));
    // the welds: a bead along the edge of each strip that lies on another
    const weld = [], wm = new THREE.MeshStandardMaterial({ color: new THREE.Color(mc[1]).multiplyScalar(0.8), roughness: 0.4 });
    memS.forEach((rc, k) => {
      const alongS = rc[2] - rc[0] > rc[3] - rc[1];
      for (const e of alongS ? [rc[1], rc[3]] : [rc[0], rc[2]]) {
        const over = memS.some((o, q) => q < k && (alongS ? e > o[1] && e < o[3] : e > o[0] && e < o[2]));
        if (!over) continue;
        const n = Math.ceil((alongS ? rc[2] - rc[0] : rc[3] - rc[1]) / c);
        for (let q = 0; q < n; q++) {
          const a = (alongS ? rc[0] : rc[1]) + (q + 0.5) * c, [s, t2] = alongS ? [a, e] : [e, a], [ii, jj] = [Math.floor(s / c), Math.floor(t2 / c)];
          if (!area.on(ii, jj)) continue;
          const p = W(s, t2, top(s, t2) + ROOF.mem + 0.4 * k + 1.5), geo = new THREE.BoxGeometry(alongS ? c : MM(12), MM(3), alongS ? MM(12) : c);
          geo.rotateY(Math.atan2(-b.u[1], b.u[0])); geo.translate(...p); geo.deleteAttribute('uv'); weld.push(geo.toNonIndexed());
        }
      }
    });
    if (weld.length) add(mergeGeometries(weld, false), wm, false);
  }
  // the field closed: turned up the parapet, the drain
  if (memDone) {
    const pos = [], bars = [], { ni, nj } = b;
    // (a low parapet: the membrane up its whole height, under the coping; a wall: 150 over the membrane at least, 300 over the slab —
    // the realist, 425: the insulation and the wedges take 260 of it; r.upS: the sides turned up so far)
    const lows = parapetLines(b, units).map((l) => (l.y - top0) / MM(1)), low = lows.length && lows.every((h) => h <= 650) ? Math.min(...lows) : 0;
    for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) {
      if (!area.on(i, j)) continue; let side = 0;
      for (const [q, e0, e1] of [[[i + 1, j], [i + 1, j], [i + 1, j + 1]], [[i - 1, j], [i, j + 1], [i, j]], [[i, j + 1], [i + 1, j + 1], [i, j + 1]], [[i, j - 1], [i, j], [i + 1, j]]]) {
        if (side++ >= (r.upS ?? 4)) continue;
        if (area.on(...q) || isHole(...q)) continue;   // (at an opening: its curb, below)
        const bq = q[0] >= 0 && q[1] >= 0 && q[0] < ni && q[1] < nj ? q[1] * ni + q[0] : -1, up = bq >= 0 && area.blocked[bq] ? (area.up[bq] || low || Math.max(ROOF.upstand, top(e0[0] * c, e0[1] * c) + ROOF.mem + 150)) : 0, onUp = bq >= 0 && area.up[bq] > 0;   // (off the grid: the slab's edge — a cell index there would wrap to the next row)
        const [s0, t0] = [e0[0] * c, e0[1] * c], [s1, t1] = [e1[0] * c, e1[1] * c];
        const h0 = top(s0, t0) + ROOF.mem, h1 = top(s1, t1) + ROOF.mem;
        const A = W(s0, t0, Math.max(h0, up)), B = W(s1, t1, Math.max(h1, up)), C = W(s0, t0, 0), D = W(s1, t1, 0);
        // (4 mm off the masonry it is turned up: on its very face the white block glittered through it, 446)
        if (up) { const ds = (i - q[0]) * MM(4), dt = (j - q[1]) * MM(4); for (const e of [A, B, C, D]) { e[0] += ds * b.u[0] - dt * b.u[1]; e[2] += ds * b.u[1] + dt * b.u[0]; } }
        pos.push(...A, ...C, ...B, ...B, ...C, ...D);
        // (on a terrace's upstand the membrane's edge under an aluminium termination bar 40 × 3 on dowels every 200, sealed — the realist)
        if (onUp) bars.push([s0, t0, s1, t1, Math.max(h0, up) - 25]);
      }
    }
    if (bars.length) {
      const parts = [], yaw2 = Math.atan2(-b.u[1], b.u[0]);
      for (const [s0, t0, s1, t1, y] of bars) { const [x0, , z0] = W(s0, t0, 0), [x1, , z1] = W(s1, t1, 0), L2 = Math.hypot(x1 - x0, z1 - z0); if (L2 < 1e-6) continue; const g = new THREE.BoxGeometry(L2 + MM(1), MM(40), MM(4)); g.rotateY(-Math.atan2(z1 - z0, x1 - x0)); g.translate((x0 + x1) / 2, top0 + MM(y), (z0 + z1) / 2); g.deleteAttribute('uv'); parts.push(g); }
      if (parts.length) add(mergeGeometries(parts, false), new THREE.MeshStandardMaterial({ color: 0x9a9ea2, metalness: 1, roughness: 0.45 }), false);
    }
    if (pos.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); add(g, new THREE.MeshStandardMaterial({ color: mc[1], roughness: 0.5, side: THREE.DoubleSide })); }
    // an opening in the slab (the stair well): a curb round it 300 mm over the roof, the
    // membrane turned up it and over its top, the coping on it, a skylight on the curb
    // (aluminium frame, double glazing) — as a roof hatch / lantern over a stair
    const yaw = Math.atan2(-b.u[1], b.u[0]), cw = MM(120), memMat = new THREE.MeshStandardMaterial({ ...memTex(mc[1]), roughness: 0.5 });
    const cc = COP_COLOURS[r.cop] || COP_COLOURS.zinc, copMat = new THREE.MeshStandardMaterial({ color: cc[1], roughness: 0.32, metalness: cc[2], normalMap: metalNormal() });
    const alu = new THREE.MeshStandardMaterial({ color: 0x2a2c2f, roughness: 0.4, metalness: 0.6 });
    const bx = (s0, t0, s1, t1, y0, y1, mat, list) => {
      const [x, z] = toWorld(b, (s0 + s1) / 2, (t0 + t1) / 2), g = new THREE.BoxGeometry(s1 - s0, y1 - y0, t1 - t0);
      g.rotateY(yaw); g.translate(x, (y0 + y1) / 2, z); g.deleteAttribute('uv'); (list || []).push(g.toNonIndexed()); return g;
    };
    for (const [a0, b0, a1, b1, isLift] of b.holes || []) {
      if (isLift) continue;   // (a lift's: its shaft comes up through it, no skylight)
      if (area.terrace) continue;   // (a terrace's opening: an open court with its upstand and railing round it — the olive grows through it)
      const S0 = a0 * c, T0 = b0 * c, S1 = a1 * c, T1 = b1 * c;
      const hTop = Math.max(...[[S0, T0], [S1, T0], [S1, T1], [S0, T1]].map(([s2, t2]) => top(s2 - cw, t2 - cw))) + ROOF.mem;
      const y0 = top0, yC = top0 + MM(hTop + ROOF.upstand), curb = [], cap = [], frame = [], glass = [];
      // the curb (four sides, on the roof round the opening), the membrane over it
      for (const [p0, q0, p1, q1] of [[S0 - cw, T0 - cw, S1 + cw, T0], [S0 - cw, T1, S1 + cw, T1 + cw], [S0 - cw, T0, S0, T1], [S1, T0, S1 + cw, T1]]) {
        bx(p0, q0, p1, q1, y0, yC, null, curb);
        bx(p0 - MM(25), q0 - MM(25), p1 + MM(25), q1 + MM(25), yC, yC + MM(3), null, cap);
      }
      // the skylight: its frame on the curb, the glass a little higher in the middle (it sheds water)
      const fy = yC + MM(3), fh = MM(70);
      for (const [p0, q0, p1, q1] of [[S0 - cw, T0 - cw, S1 + cw, T0 - cw + MM(60)], [S0 - cw, T1 + cw - MM(60), S1 + cw, T1 + cw], [S0 - cw, T0 - cw, S0 - cw + MM(60), T1 + cw], [S1 + cw - MM(60), T0 - cw, S1 + cw, T1 + cw]]) bx(p0, q0, p1, q1, fy, fy + fh, null, frame);
      bx(S0 - cw + MM(40), T0 - cw + MM(40), S1 + cw - MM(40), T1 + cw - MM(40), fy + fh - MM(10), fy + fh + MM(14), null, glass);
      if (curb.length) add(mergeGeometries(curb, false), memMat);
      if (cap.length) add(mergeGeometries(cap, false), copMat);
      if (frame.length) add(mergeGeometries(frame, false), alu);
      if (glass.length) { const gm = new THREE.Mesh(mergeGeometries(glass, false), winMats().glass); gm.renderOrder = 2; group.add(gm); }
    }
    // the drain: a collar welded to the membrane, the strainer dome with its ribs
    for (const [ds, dt] of r.drains || [r.drain]) { const P0 = W(ds, dt, top(ds, dt) + ROOF.mem);
    const dm = new THREE.MeshStandardMaterial({ color: 0x2a2c2f, roughness: 0.55 }), dark = new THREE.MeshStandardMaterial({ color: 0x111214, roughness: 0.6 });
    const col = new THREE.Mesh(new THREE.CylinderGeometry(MM(210), MM(230), MM(10), 32), dm); col.position.set(P0[0], P0[1] + MM(5), P0[2]);
    const hole = new THREE.Mesh(new THREE.CylinderGeometry(MM(110), MM(110), MM(4), 24), dark); hole.position.set(P0[0], P0[1] + MM(11), P0[2]);
    group.add(col, hole);
    for (let k = 0; k < 8; k++) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(MM(100), MM(5), 4, 16, Math.PI), dm);
      rib.position.set(P0[0], P0[1] + MM(12), P0[2]); rib.rotation.set(0, k * Math.PI / 8, 0); group.add(rib);
    } }
  }
  // the ballast
  const grav = r.grav === 'all' ? null : new Set(r.grav || []), gl = live && live.layer === 'grav' ? live.cells : null;
  if (r.grav === 'all' || (grav && grav.size) || gl?.length) {
    const cells = [];
    for (let j = 0; j < b.nj; j++) for (let i = 0; i < b.ni; i++) { const k = j * b.ni + i; if (area.on(i, j) && (r.grav === 'all' || grav.has(k) || gl?.includes(k))) cells.push([i * c, j * c, (i + 1) * c, (j + 1) * c]); }
    const t = gravelTex();
    add(sheet(cells, (s, t2) => top(s, t2) + ROOF.mem + ROOF.gravel, (s, t2) => [mmS(s) / 1.2, mmS(t2) / 1.2], 0), new THREE.MeshStandardMaterial({ ...t, roughness: 0.95 }));
  }
  // the green roof: the sedum on its substrate, the aluminium edge profile where it meets the gravel
  const green = new Set(r.green || []), glv = live && live.layer === 'green' ? live.cells : null;
  if (green.size || glv?.length) {
    const on = (k) => green.has(k) || !!glv?.includes(k), cells = [];
    for (let j = 0; j < b.nj; j++) for (let i = 0; i < b.ni; i++) if (area.on(i, j) && on(j * b.ni + i)) cells.push([i * c, j * c, (i + 1) * c, (j + 1) * c]);
    const t = sedumTex(), hG = (s, t2) => top(s, t2) + ROOF.mem + ROOF.green;
    add(sheet(cells, hG, (s, t2) => [mmS(s) / 1.6, mmS(t2) / 1.6], 0), new THREE.MeshStandardMaterial({ ...t, roughness: 0.9, normalScale: new THREE.Vector2(1.2, 1.2) }));
    // (round the green: the profile's face from the gravel up past the substrate, 2 mm)
    const edge = [], has = (i, j) => i >= 0 && j >= 0 && i < b.ni && j < b.nj && area.on(i, j) && on(j * b.ni + i);
    for (let j = 0; j < b.nj; j++) for (let i = 0; i < b.ni; i++) {
      if (!has(i, j)) continue;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (has(i + di, j + dj)) continue;
        const s0 = (di > 0 ? i + 1 : di < 0 ? i : i) * c, s1 = (di > 0 ? i + 1 : di < 0 ? i : i + 1) * c, t0 = (dj > 0 ? j + 1 : dj < 0 ? j : j) * c, t1 = (dj > 0 ? j + 1 : dj < 0 ? j : j + 1) * c;
        const a = W(s0, t0, top(s0, t0) + ROOF.mem), e = W(s1, t1, top(s1, t1) + ROOF.mem), hh = MM(ROOF.green + 10);
        const L2 = Math.hypot(e[0] - a[0], e[2] - a[2]), bx = new THREE.BoxGeometry(L2 + MM(2), hh, MM(3));
        bx.rotateY(-Math.atan2(e[2] - a[2], e[0] - a[0])); bx.translate((a[0] + e[0]) / 2, (a[1] + e[1]) / 2 + hh / 2, (a[2] + e[2]) / 2);
        edge.push(bx);
      }
    }
    if (edge.length) add(mergeGeometries(edge, false), new THREE.MeshStandardMaterial({ color: 0xb4b8bc, metalness: 0.85, roughness: 0.35 }));
  }
  // a terrace's deck: porcelain stoneware 600 × 600 × 20 in travertine (the photo — ambientCG Travertine009; natural travertine on
  // pedestals is 30–40 thick: the realist), each tile its own window of the photo, its veins one way (turned 0 / 180° only), 4 mm
  // open joints; the tiles level on adjustable pedestals — one on each crossing of the joints, under the four tiles' corners; the
  // pedestals set out a row or two ahead of the tiles; the layout centred so that the cut at each edge is ≥ half a tile
  const deck = new Set(r.deck || []), dlv = live && live.layer === 'deck' ? live.cells : null;
  if (deck.size || dlv?.length) {
    const has = (i, j) => i >= 0 && j >= 0 && i < b.ni && j < b.nj && area.on(i, j) && (deck.has(j * b.ni + i) || !!dlv?.includes(j * b.ni + i));
    const T = MM(600), J = MM(4), cells = [];
    let sa = Infinity, sb = -Infinity, ta = Infinity, tb = -Infinity;
    for (let j = 0; j < b.nj; j++) for (let i = 0; i < b.ni; i++) if (area.on(i, j)) { cells.push([i, j]); sa = Math.min(sa, i * c); sb = Math.max(sb, (i + 1) * c); ta = Math.min(ta, j * c); tb = Math.max(tb, (j + 1) * c); }
    const off = (lo, hi) => { const cut = ((hi - lo) % T) / 2; return lo + cut - (cut < T / 2 ? T / 2 : 0); };
    const os = off(sa, sb), ot = off(ta, tb), ti = (s2) => Math.floor((s2 - os) / T), tj = (t2) => Math.floor((t2 - ot) / T);
    // (the deck's level: over the highest point of the membrane under the whole terrace, the shortest pedestal 30)
    let hMax = 0; for (const [i, j] of cells) hMax = Math.max(hMax, top((i + 0.5) * c, (j + 0.5) * c));
    const yD = hMax + ROOF.mem + ROOF.pedestal, tiles = new Map(), all = new Map();
    for (const [i, j] of cells) {
      const key = ti((i + 0.5) * c) + ':' + tj((j + 0.5) * c), put = (M) => { const q = M.get(key) || M.set(key, [Infinity, Infinity, -Infinity, -Infinity]).get(key); q[0] = Math.min(q[0], i * c); q[1] = Math.min(q[1], j * c); q[2] = Math.max(q[2], (i + 1) * c); q[3] = Math.max(q[3], (j + 1) * c); };
      put(all); if (has(i, j)) put(tiles);
    }
    let rowMax = -Infinity; for (const key of tiles.keys()) rowMax = Math.max(rowMax, +key.split(':')[1]);
    const rect = (key, q) => { const [a2, e2] = key.split(':').map(Number); return [Math.max(q[0], os + a2 * T + J / 2), Math.max(q[1], ot + e2 * T + J / 2), Math.min(q[2], os + (a2 + 1) * T - J / 2), Math.min(q[3], ot + (e2 + 1) * T - J / 2)]; };
    const pos = [], uv = [], col = [], ped = new Map();
    let seed = 1337; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (const [key, q] of all) {
      const [a2, e2] = key.split(':').map(Number), [s0, t0, s1, t1] = rect(key, q);
      if (s1 - s0 < MM(40) || t1 - t0 < MM(40)) continue;
      // (its pedestals: under its corners, one per crossing — set out when its row is laid or the next one is)
      if (e2 <= rowMax + 1) for (const [s2, t2] of [[s0, t0], [s1, t0], [s1, t1], [s0, t1]]) { const k2 = Math.round(s2 / MM(20)) + ':' + Math.round(t2 / MM(20)); if (!ped.has(k2)) ped.set(k2, [s2, t2]); }
      if (!tiles.has(key)) continue;
      seed = ((((a2 * 73856093) ^ (e2 * 19349663)) & 0x7fffffff) % 2147483646) + 1;
      const ou = rnd() * 0.4, ov = rnd() * 0.4, flip = rnd() < 0.5, sh = 0.94 + rnd() * 0.1;
      const lift = live && live.layer === 'deck' && live.lift && dlv?.includes(Math.floor((s0 + s1) / 2 / c) + Math.floor((t0 + t1) / 2 / c) * b.ni) ? live.lift : 0;
      const tuv = (s2, t2) => { let u2 = (s2 - os - a2 * T) / T * 0.6, v2 = (t2 - ot - e2 * T) / T * 0.6; if (flip) { u2 = 0.6 - u2; v2 = 0.6 - v2; } return [ou + u2, ov + v2]; };
      const y1 = yD + 20 + lift, y0 = yD + lift, cs = [[s0, t0], [s1, t0], [s1, t1], [s0, t1]];
      const P1 = cs.map(([s2, t2]) => W(s2, t2, y1)), P0 = cs.map(([s2, t2]) => W(s2, t2, y0));
      for (const id of [0, 3, 1, 1, 3, 2]) { pos.push(...P1[id]); uv.push(...tuv(...cs[id])); col.push(sh, sh, sh * 0.98); }
      for (let k = 0; k < 4; k++) { const k2 = (k + 1) % 4; for (const [p, u] of [[P0[k], cs[k]], [P0[k2], cs[k2]], [P1[k2], cs[k2]], [P0[k], cs[k]], [P1[k2], cs[k2]], [P1[k], cs[k]]]) { pos.push(...p); uv.push(...tuv(...u)); col.push(sh * 0.8, sh * 0.8, sh * 0.78); } }
    }
    if (pos.length) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
      add(g, new THREE.MeshStandardMaterial({ map: photo('travertine', 'col.jpg', true), normalMap: photo('travertine', 'nor.jpg'), roughness: 0.9, vertexColors: true }));
    }
    if (ped.size) {
      // (a pedestal: a round base Ø200 on the membrane, the threaded column, the head with its four spacer lugs)
      const parts = [];
      for (const [s2, t2] of ped.values()) { const P = W(s2, t2, 0), h0 = top(s2, t2) + ROOF.mem, hm = Math.max(10, yD - h0);
        const base = new THREE.CylinderGeometry(MM(100), MM(100), MM(6), 16); base.translate(P[0], P[1] + MM(h0 + 3), P[2]); parts.push(base);
        const colm = new THREE.CylinderGeometry(MM(30), MM(30), MM(hm), 10); colm.translate(P[0], P[1] + MM(h0 + hm / 2), P[2]); parts.push(colm);
        const head = new THREE.CylinderGeometry(MM(60), MM(60), MM(5), 14); head.translate(P[0], P[1] + MM(yD - 2.5), P[2]); parts.push(head);
        for (const g of parts.slice(-3)) g.deleteAttribute('uv'); }
      add(mergeGeometries(parts, false), new THREE.MeshStandardMaterial({ color: 0x2b2d2f, roughness: 0.7 }), false);
    }
    group.userData.deckY = yD;
  }
  // the coping
  const cop = r.copS === 'all' ? parapetLines(b, units).map((l) => [...l.p0, ...l.p1, l.y, l.w]) : [...(r.copS || []), ...(live && live.layer === 'cop' && live.seg ? [live.seg] : [])];
  if (cop.length) {
    const cc = COP_COLOURS[r.cop] || COP_COLOURS.zinc, parts = [], bs = onSlab(units, b), hi = units.filter((u) => u.p && u.s && u.q && u.kind !== 'prop' && cop.some((q) => Math.abs(u.p[1] + u.s[1] / 2 - q[4]) < MM(60))).map(boxOf); hi.push(...bs.filter((x) => cop.some((q) => Math.abs(x.top - q[4]) < MM(60)) && !hi.includes(x)));
    // (an end with no masonry past it — a corner, a free end: the cap out over it 50, its fold down that face too, 446)
    const free = (x, z) => !hi.some((u) => { const dx = x - u.x, dz = z - u.z; return Math.abs(dx * u.ux + dz * u.uz) < u.hl + MM(8) && Math.abs(-dx * u.uz + dz * u.ux) < u.hw + MM(8); });
    for (let [x0, z0, x1, z1, y, w] of cop) {
      { const l = Math.hypot(x1 - x0, z1 - z0), ex = (x1 - x0) / l, ez = (z1 - z0) / l, o = MM(30), k = MM(50), e0 = free(x0 - ex * o, z0 - ez * o), e1 = free(x1 + ex * o, z1 + ez * o); if (e0) { x0 -= ex * k; z0 -= ez * k; } if (e1) { x1 += ex * k; z1 += ez * k; }
        for (const [on, x, z, sg] of [[e0, x0, z0, 1], [e1, x1, z1, -1]]) if (on) for (const [th, hh, dy, off] of [[2, 45, -20, 1], [12, 3, -42, 6]]) { const g = new THREE.BoxGeometry(MM(th), MM(hh), w + MM(100)); g.rotateY(Math.atan2(-ez, ex)); g.translate(x + ex * sg * MM(off), y + MM(dy), z + ez * sg * MM(off)); g.deleteAttribute('uv'); parts.push(g.toNonIndexed()); } }
      const L2 = Math.hypot(x1 - x0, z1 - z0), yaw = Math.atan2(-(z1 - z0), x1 - x0), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, W2 = w + MM(100);
      const nx = -(z1 - z0) / L2, nz = (x1 - x0) / L2;
      const put = (geo, ox, oy, oz) => { geo.rotateY(yaw); geo.translate(cx + ox, y + oy, cz + oz); geo.deleteAttribute('uv'); parts.push(geo.toNonIndexed()); };
      // the cap, a slight fall inward, the drips both sides, the joint strip at its end
      put(new THREE.BoxGeometry(L2, MM(2), W2), 0, MM(3), 0);
      for (const sd of [-1, 1]) put(new THREE.BoxGeometry(L2, MM(45), MM(2)), nx * sd * W2 / 2, -MM(20), nz * sd * W2 / 2);
      for (const sd of [-1, 1]) put(new THREE.BoxGeometry(L2, MM(3), MM(12)), nx * sd * (W2 / 2 - MM(6)), MM(-42), nz * sd * (W2 / 2 - MM(6)));
      const ex = (x1 - x0) / L2, ez = (z1 - z0) / L2; put(new THREE.BoxGeometry(MM(30), MM(3), W2), ex * (L2 / 2 - MM(15)), MM(5), ez * (L2 / 2 - MM(15)));
    }
    add(mergeGeometries(parts, false), new THREE.MeshStandardMaterial({ color: cc[1], roughness: 0.32, metalness: cc[2], normalMap: metalNormal() }));
  }
  // the roll at the end of the strip being rolled out
  if (live?.roll && live.rect) {
    const [a0, b0, a1, b1] = live.rect, A = live.roll.along, rad = MM(live.layer === 'vap' || live.layer === 'cure' ? 55 : 85), len = A ? b1 - b0 : a1 - a0;
    const s = A ? live.roll.end : (a0 + a1) / 2, t2 = A ? (b0 + b1) / 2 : live.roll.end, h = live.layer === 'vap' || live.layer === 'cure' ? 1 : top(s, t2) + ROOF.mem;
    const P0 = W(s, t2, h), roll = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, len, 24), new THREE.MeshStandardMaterial(live.layer === 'cure' ? { color: 0xe4e6e3, roughness: 0.58, envMapIntensity: 0.3, normalMap: photo('', 'film_nor.jpg') } : { ...(live.layer === 'vap' ? vapTex() : memTex(mc[1])), roughness: 0.45 }));
    const yaw = Math.atan2(-b.u[1], b.u[0]);
    roll.rotation.set(Math.PI / 2, 0, 0); roll.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), yaw + (A ? 0 : Math.PI / 2));
    roll.position.set(P0[0], P0[1] + rad, P0[2]); roll.castShadow = true; group.add(roll);
  }
  group.userData.roof = r;
  return group;
}

// the parapet's top: its lines (the top units, along each wall) → [{ p0, p1 (x, z), y, w, ux, uz }]
export function parapetLines(b, units) {
  const all = units.filter((u) => u.p && u.s && u.q && u.kind !== 'prop').map(boxOf), par = onSlab(units, b);
  const up = new Set(par); let grown = true;
  while (grown) { grown = false; for (const x of all) if (!up.has(x) && [...up].some((y) => Math.abs(x.bot - y.top) < MM(25) && Math.hypot(x.x - y.x, x.z - y.z) < x.hl + y.hl)) { up.add(x); grown = true; } }
  // (a block under the joint of two laid half a block on has their ends over it — 300 off its middle: covered too, no coping on that course)
  const tops = [...up].filter((x) => ![...up].some((y) => y !== x && Math.abs(y.bot - x.top) < MM(25) && Math.hypot(x.x - y.x, x.z - y.z) < (Math.abs(x.ux * y.uz - x.uz * y.ux) < 0.1 && Math.abs((y.x - x.x) * x.uz - (y.z - x.z) * x.ux) < MM(60) ? x.hl + y.hl - MM(60) : Math.max(x.hl, y.hl))));
  const lines = [];
  for (const x of tops) {
    let ux = x.ux, uz = x.uz; if (ux < -1e-6 || (Math.abs(ux) < 1e-6 && uz < 0)) { ux = -ux; uz = -uz; }
    const d = -x.x * uz + x.z * ux, a = x.x * ux + x.z * uz;
    let l = lines.find((q) => Math.abs(q.ux * uz - q.uz * ux) < 0.05 && Math.abs(q.d - d) < x.hw + MM(40) && Math.abs(q.y - x.top) < MM(40));
    if (!l) lines.push((l = { ux, uz, d, y: x.top, w: x.hw * 2, iv: [] }));
    l.iv.push([a - x.hl, a + x.hl]);
  }
  const out = [];
  for (const l of lines) {
    l.iv.sort((p, q) => p[0] - q[0]);
    const m = []; for (const v of l.iv) { if (m.length && v[0] <= m.at(-1)[1] + MM(30)) m.at(-1)[1] = Math.max(m.at(-1)[1], v[1]); else m.push([...v]); }
    for (let [a0, a1] of m) {
      // (several slabs at one level — a row's sections: each the parapet over itself; an end past its edge no more than a wall's thickness is its own)
      { const F = (a) => toFrame(b, l.ux * a - l.uz * l.d, l.uz * a + l.ux * l.d), P0 = F(a0), P1 = F(a1), ex = [b.ni * b.c, b.nj * b.c], tol = MM(400); let u0 = 0, u1 = 1; for (const k of [0, 1]) { const d = P1[k] - P0[k]; for (const [lim, sg] of [[0, -1], [ex[k], 1]]) { const p0 = (P0[k] - lim) * sg, p1 = (P1[k] - lim) * sg; if (p0 <= tol && p1 <= tol) continue; if (Math.abs(d) < 1e-9 || (p0 > 0 && p1 > 0)) { u1 = -1; continue; } const f = (lim - P0[k]) / d; if (p0 > 0) u0 = Math.max(u0, f); else u1 = Math.min(u1, f); } } if (u1 - u0 < 1e-6) continue; const D = a1 - a0; a1 = a0 + D * u1; a0 += D * u0; }
      out.push({ p0: [l.ux * a0 - l.uz * l.d, l.uz * a0 + l.ux * l.d], p1: [l.ux * a1 - l.uz * l.d, l.uz * a1 + l.ux * l.d], a0, a1, y: l.y, w: l.w, ux: l.ux, uz: l.uz, d: l.d }); }
  }
  return out;
}
