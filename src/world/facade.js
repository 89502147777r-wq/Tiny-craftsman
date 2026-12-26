import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MODEL_SCALE } from '../config.js';
import { canvas, asTex, normalOf } from './roof.js';
import { wallLines, masonry, findOpenings, findCorners } from '../tools/windowFit.js';
import { beltContains, plan } from '../tools/belt.js';
import { secOf, fillOf, colTop } from './columns.js';
import { gableWalls, GROUND } from './pitched.js';
import { houseOutside } from '../tools/pitchedTool.js';
import { printLogo } from './brandPrint.js';
import { coatFaces, tallRegion } from './coatRegion.js';
import { unitBoxes } from '../tools/freeBrick.js';

// The facade (мокрый фасад / навесные панели), laid piece by piece as on site:
//   eps  – the insulation: facade EPS boards 1000 × 500 × 100 on glue, staggered, cut at the
//          openings and the corners; 5 dowels («грибки») each,
//   mesh – the base coat with the fibreglass mesh: rolls 1 m wide, 100 mm overlaps,
//   fin  – the finish: a thin-coat plaster (короед / шуба, a colour) put on by hand, or
//          facade panels (wood, stone, clinker) hung piece by piece.
export const FACADE = { eps: 100, epsL: 1000, epsW: 500, xpsL: 1200, xpsW: 600, base: 5, plaster: 3, panel: 20, meshW: 1000, meshLap: 100, dowel: 60 };
export const PLASTER_COLOURS = {
  white: ['Белый', '#ecebe6'], ivory: ['Слоновая кость', '#e6dcc6'], sand: ['Песочный', '#d6c29c'], beige: ['Бежевый', '#c9b08c'],
  grey: ['Светло-серый', '#b9bbb8'], graphite: ['Графит', '#55585b'], terra: ['Терракота', '#b46f4f'], olive: ['Оливковый', '#8f9172'],
};
export const PLASTER_KINDS = { bark: 'Короед', fur: 'Шуба' };
// the panels: a type, then its colour (a key 'type:colour'); the old keys still read
export const PANEL_TYPES = {
  stone: ['Камень', { sandstone: ['Песчаник', ['#cdb894', '#b9a37c', '#d9c8a6', '#a99372']], slate: ['Сланец', ['#6b6f72', '#55595c', '#81848a', '#625f58']], travertine: ['Травертин', ['#e2d6bd', '#cfc0a2', '#ebe1cb', '#bfae8c']], granite: ['Гранит', ['#5a5450', '#6c6560', '#48433f', '#7a726a']], rust: ['Рваный ржавый', ['#9a6b45', '#b5875a', '#7d5537', '#c49a6c']] }],
  clinker: ['Клинкер', { red: ['Красный', ['#9c4a33', '#7c3626', '#b35d40']], brown: ['Коричневый', ['#5e3a2a', '#6f4632', '#4c2e22']], straw: ['Соломенный', ['#d5b779', '#c7a663', '#e0c58e']], graphite: ['Графит', ['#3d3d40', '#4a494b', '#2f2f32']], white: ['Белый', ['#e8e4dc', '#d9d4ca', '#f1eee8']] }],
  wood: ['Планкен', { oak: ['Светлый дуб', ['#b98a58', '#8c6038']], walnut: ['Термо-орех', ['#6b4429', '#43281a']], wenge: ['Венге', ['#3f2a20', '#24170f']], grey: ['Серый состаренный', ['#8d8a83', '#5f5c56']] }],
  // the ventilated facade (навесной вентфасад): big flat panels on an aluminium subframe, open joints
  porc: ['Керамогранит 1200×600', { concrete: ['Под бетон', ['#b4b3ae', '#a09f9a', '#c2c0ba']], sandstone: ['Под песчаник', ['#cdb894', '#b9a37c', '#d4c09c']], anthracite: ['Бетон антрацит', ['#3b3c3e', '#2f3032', '#47484a']], marble: ['Мрамор белый', ['#e9e7e2', '#c9c6c0', '#8d8b88']], nero: ['Мрамор неро', ['#1d1e20', '#2b2c2e', '#8d8e90']], travertine: ['Травертин', ['#d8c9ab', '#c4b393', '#e3d7be']], granite: ['Гранит серый', ['#a9a7a2', '#8f8d88', '#c3c1bc']], terrazzo: ['Терраццо', ['#e4ded6', '#b9a99c', '#6b6f69']] }],
  fc: ['Фиброцемент', { white: ['Белый', ['#e6e5e0']], grey: ['Светло-серый', ['#b6b7b4']], sand: ['Песочный', ['#cbb994']], olive: ['Оливковый', ['#7c8270']], terra: ['Терракота', ['#a8644a']], graphite: ['Графит', ['#4a4c4f']] }],
  hpl: ['HPL-панели', { oak: ['Дуб (декор)', ['#b8895a', '#8a5f39']], walnut: ['Орех (декор)', ['#6e472d', '#4a2e1c']], wenge: ['Венге (декор)', ['#3d2f27', '#2a201a']], white: ['Белый глянец', ['#efeeea']], red: ['Красный', ['#8e2b25']], anthracite: ['Антрацит', ['#36383b']] }],
  cas: ['Металлокассеты', { graphite: ['RAL 7016 графит', ['#474d53']], silver: ['RAL 9006 серебро', ['#a5a8a6']], white: ['RAL 9016 белый', ['#eeeee8']], bronze: ['Бронза', ['#5f4a37']], black: ['RAL 9005 чёрный', ['#1d1e20']], corten: ['Кортен', ['#8a4a26', '#6f3a1e', '#a35c30']] }],
};
const KIND = { stone: 'stone', clinker: 'brick', wood: 'wood', porc: 'porc', fc: 'fc', hpl: 'hpl', cas: 'cas' };
// the size of one panel (mm, along × up) — the old kinds: 1000 × 500 boards of a pattern
const MOD = { porc: [1200, 600], fc: [1200, 600], hpl: [1220, 610], cas: [1000, 500] };
export const VENT = (key) => !!MOD[(PANELS[key] || [])[1]];
export const panelMod = (key) => MOD[(PANELS[key] || [])[1]] || [1000, 500];
export const PANELS = {};
for (const [t, [tn, cols]] of Object.entries(PANEL_TYPES)) for (const [c, [cn, pal]] of Object.entries(cols)) PANELS[`${t}:${c}`] = [`${tn} — ${cn.toLowerCase()}`, KIND[t], pal];
for (const [o, n] of Object.entries({ oak: 'wood:oak', walnut: 'wood:walnut', sandstone: 'stone:sandstone', slate: 'stone:slate', clinker: 'clinker:red' })) PANELS[o] = PANELS[n];

const TEX = {};
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const grey = (v) => { const k = Math.max(0, Math.min(255, Math.round(v * 255))); return `rgb(${k},${k},${k})`; };
const shade = (hex, f) => { const c = new THREE.Color(hex); c.multiplyScalar(f); return '#' + c.getHexString(); };
// a blob in the height: a radial gradient (wrapped round the tile)
function blob(h, n, x, y, r, v, a = 1) {
  for (const ox of [-n, 0, n]) for (const oy of [-n, 0, n]) {
    const X = x + ox, Y = y + oy; if (X < -r || Y < -r || X > n + r || Y > n + r) continue;
    const gr = h.createRadialGradient(X, Y, 0, X, Y, r); gr.addColorStop(0, `rgba(${v},${v},${v},${a})`); gr.addColorStop(1, `rgba(${v},${v},${v},0)`); h.fillStyle = gr; h.fillRect(X - r, Y - r, 2 * r, 2 * r);
  }
}

// ---- the mineral wool of a ventilated facade: a stone-wool slab 1000 × 600, yellow-brown fibres,
// a denser darker skin on the face, the edges a little ragged --------------------------------------
export function woolTex() {
  if (TEX.wool) return TEX.wool;
  const n = 512, m = 307, c = canvas(n, m), g = c.getContext('2d'), hc = canvas(n, m), h = hc.getContext('2d');
  g.fillStyle = '#b89a62'; g.fillRect(0, 0, n, m); h.fillStyle = '#808080'; h.fillRect(0, 0, n, m);
  for (let i = 0; i < 9000; i++) {
    const x = rnd() * n, y = rnd() * m, l = 3 + rnd() * 12, a = (rnd() - 0.5) * 0.9, v = rnd();
    g.strokeStyle = v < 0.5 ? `rgba(120,92,50,${0.15 + rnd() * 0.2})` : `rgba(225,200,150,${0.12 + rnd() * 0.2})`; g.lineWidth = 0.6 + rnd() * 0.8;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    h.strokeStyle = `rgba(${v < 0.5 ? 90 : 170},${v < 0.5 ? 90 : 170},${v < 0.5 ? 90 : 170},0.25)`; h.lineWidth = 1; h.beginPath(); h.moveTo(x, y); h.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); h.stroke();
  }
  // the edges: a darker ragged rim (the slabs butt tight, the joint just shows)
  g.fillStyle = 'rgba(70,50,25,0.55)'; for (let x = 0; x < n; x += 2) { g.fillRect(x, 0, 2, 1 + rnd() * 3); g.fillRect(x, m - 1 - rnd() * 3, 2, 4); } for (let y = 0; y < m; y += 2) { g.fillRect(0, y, 1 + rnd() * 3, 2); g.fillRect(n - 1 - rnd() * 3, y, 4, 2); }
  bake(c, hc, 0.9, 0.3);
  const t = asTex(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return (TEX.wool = { map: t, normalMap: normalOf(hc, 4), roughness: 1 });
}
// the windproof membrane: a white spun sheet, the maker's print in rows, translucent (the wool
// shows through a little)
export function membraneTex() {
  if (TEX.mb) return TEX.mb;
  const n = 512, c = canvas(n), g = c.getContext('2d');
  g.fillStyle = 'rgba(236,238,240,0.86)'; g.fillRect(0, 0, n, n);
  for (let i = 0; i < 2500; i++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '255,255,255' : '160,165,175'},${0.08 + rnd() * 0.1})`; g.fillRect(rnd() * n, rnd() * n, 2 + rnd() * 10, 1 + rnd() * 2); }
  const t = asTex(c); printLogo(c, t, { alpha: 0.7, tint: 'rgb(40,90,170)', w: 130 });   // (the maker's print: the game's logo)
  return (TEX.mb = { map: t, roughness: 0.75 });
}

// ---- the insulation: a white EPS board 1000 × 500 (the beads, the stamp, the edges) ------------
export function epsTex() {
  if (TEX.eps) return TEX.eps;
  // (1 mm a pixel; the beads 3–5 mm packed side by side, pressed almost flat at the face: rings thrown at random ran together into lumps of
  // 10–30 mm, a face as if splashed — the realist, 435)
  const n = 1024, m = 512, c = canvas(n, m), g = c.getContext('2d'), hc = canvas(n, m), h = hc.getContext('2d');
  const P = 4, R = P * 0.866, cols = n / P, rows = Math.round(m / R), RY = m / rows, bx = new Float32Array(cols * rows), by = new Float32Array(cols * rows), bv = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) { const k = r * cols + q; bx[k] = (q + (r % 2) / 2 + 0.25 + rnd() * 0.5) * P; by[k] = (r + 0.25 + rnd() * 0.5) * RY; bv[k] = rnd(); }
  const A = g.createImageData(n, m), B = h.createImageData(n, m);
  for (let y = 0; y < m; y++) for (let x = 0; x < n; x++) {
    let d1 = 1e9, d2 = 1e9, k1 = 0; const r0 = Math.floor(y / RY), q0 = Math.floor(x / P);
    for (let dr = -1; dr <= 1; dr++) for (let dq = -1; dq <= 1; dq++) {
      const k = ((r0 + dr + rows) % rows) * cols + (q0 + dq + cols) % cols; let dx = Math.abs(bx[k] - x), dy = Math.abs(by[k] - y); if (dx > n / 2) dx = n - dx; if (dy > m / 2) dy = m - dy;
      const d = dx * dx + dy * dy; if (d < d1) { d2 = d1; d1 = d; k1 = k; } else if (d < d2) d2 = d;
    }
    const e = Math.min(1, Math.sqrt(d2) - Math.sqrt(d1)), i = (y * n + x) * 4, v = -9 * (1 - e) + (bv[k1] - 0.5) * 7;   // (e: 0 on the line between two beads)
    A.data[i] = 240 + v; A.data[i + 1] = 240 + v; A.data[i + 2] = 234 + v; A.data[i + 3] = 255; B.data[i] = B.data[i + 1] = B.data[i + 2] = 124 + 6 * e; B.data[i + 3] = 255;
  }
  g.putImageData(A, 0, 0); h.putImageData(B, 0, 0);
  g.fillStyle = 'rgba(30,90,170,0.6)'; g.font = '26px sans-serif'; g.fillText('1000×500×100', 52, 132);
  g.fillStyle = 'rgba(120,120,110,0.35)'; for (const [x, y, w, hh] of [[0, 0, n, 6], [0, m - 6, n, 6], [0, 0, 6, m], [n - 6, 0, 6, m]]) g.fillRect(x, y, w, hh);
  h.fillStyle = '#505050'; for (const [x, y, w, hh] of [[0, 0, n, 4], [0, m - 4, n, 4], [0, 0, 4, m], [n - 4, 0, 4, m]]) h.fillRect(x, y, w, hh);
  return (TEX.eps = { map: asTex(c), normalMap: normalOf(hc, 2), roughness: 0.9 });
}
// a facade dowel's plate, Ø 60 (the realist, 435: it was a bare grey disc): the nail's head Ø 9 in its seat, two rings of holes for the glue, the rim
export function dowelTex() {
  if (TEX.dowel) return TEX.dowel;
  const n = 128, c = canvas(n), g = c.getContext('2d'), o = n / 2, mm = n / 60, disc = (x, y, r, f) => { g.fillStyle = f; g.beginPath(); g.arc(x, y, r * mm, 0, 6.2832); g.fill(); };
  g.fillStyle = '#d8d8d2'; g.fillRect(0, 0, n, n);
  g.strokeStyle = '#bcbcb5'; g.lineWidth = 1.2 * mm; g.beginPath(); g.arc(o, o, 28.6 * mm, 0, 6.2832); g.stroke();
  for (const [k, r, d, a0] of [[8, 21.5, 3, 0], [8, 13, 2.2, Math.PI / 8]]) for (let i = 0; i < k; i++) { const a = a0 + i * 2 * Math.PI / k; disc(o + Math.cos(a) * r * mm, o + Math.sin(a) * r * mm, d, '#96968e'); }
  disc(o, o, 7.5, '#b4b4ac'); disc(o, o, 6.4, '#cbcbc4'); disc(o, o, 4.6, '#8b8b85'); disc(o, o, 4, '#e2e2dc');
  return (TEX.dowel = { map: asTex(c) });
}
// its geometry: the picture on the plate's face, the rim and the back plain (one point of the picture)
export function dowelGeo(h) {
  const G = new THREE.CylinderGeometry(MM(30), MM(32), h, 16), N = G.attributes.normal, U = G.attributes.uv;
  for (let i = 0; i < U.count; i++) if (N.getY(i) < 0.9) U.setXY(i, 0.5, 0.79);
  return G;
}

// XPS (380): light green, a waffle embossed every 20 mm (1 mm, matt), a neutral print; a 1200 × 600 tile
export function xpsTex(thick = 100) {
  const key = thick === 100 ? 'xps' : 'xps' + thick; if (TEX[key]) return TEX[key];
  const n = 1024, m = 512, c = canvas(n, m), g = c.getContext('2d'), hc = canvas(n, m), h = hc.getContext('2d'), st = n / 60;   // (60 cells of 20 mm)
  g.fillStyle = '#a5cd96'; g.fillRect(0, 0, n, m); h.fillStyle = '#808080'; h.fillRect(0, 0, n, m);
  for (let i = 0; i < 1600; i++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '120,160,110' : '200,230,190'},${0.05 + rnd() * 0.06})`; g.fillRect(rnd() * n, rnd() * m, 2 + rnd() * 6, 2 + rnd() * 6); }
  // the waffle: shallow grooves in the height, a faint line in the colour (no moiré from afar: the line is soft)
  h.fillStyle = '#6c6c6c'; g.fillStyle = 'rgba(110,150,100,0.10)';
  for (let x = 0; x < n; x += st) { h.fillRect(x, 0, 2, m); g.fillRect(x, 0, 1.5, m); }
  for (let y = 0; y < m; y += st) { h.fillRect(0, y, n, 2); g.fillRect(0, y, n, 1.5); }
  g.fillStyle = 'rgba(40,50,45,0.55)'; g.font = '22px sans-serif'; g.fillText(`XPS 1200×600×${thick}`, 40, 110); g.fillText(`XPS 1200×600×${thick}`, 560, 380);
  g.fillStyle = 'rgba(90,120,80,0.35)'; for (const [x, y, w, hh] of [[0, 0, n, 3], [0, m - 3, n, 3], [0, 0, 3, m], [n - 3, 0, 3, m]]) g.fillRect(x, y, w, hh);
  return (TEX[key] = { map: asTex(c), normalMap: normalOf(hc, 1.2), roughness: 0.85 });
}
export const isXps = (F, s) => F.xps != null && s[3] <= F.xps + MM(1);
// the glue on a board's back (its rects on the face, [a0, y0, a1, y1]): EPS — a strip 40 in from its edge and three dabs in the middle;
// XPS — all over, combed (the realist: it takes no water, it is stuck on its whole face)
export function glueBack(F, s) {
  const out = [];
  for (const r of cutPiece(F, s, OFF.eps)) {
    if (isXps(F, s)) { out.push([r[0] + MM(5), r[1] + MM(5), r[2] - MM(5), r[3] - MM(5)]); continue; }   // (combed to 5 mm of its edges)
    const i = MM(30), w = MM(50);
    out.push([r[0] + i, r[1] + i, r[2] - i, r[1] + i + w], [r[0] + i, r[3] - i - w, r[2] - i, r[3] - i], [r[0] + i, r[1] + i + w, r[0] + i + w, r[3] - i - w], [r[2] - i - w, r[1] + i + w, r[2] - i, r[3] - i - w]);
    for (const f of [0.3, 0.5, 0.7]) { const a = r[0] + (r[2] - r[0]) * f, y = (r[1] + r[3]) / 2; out.push([a - MM(50), y - MM(50), a + MM(50), y + MM(50)]); }
  }
  return out;
}
// ---- the coats of glue, of wet plaster (the realist, 2026-12-13): smoothed with a trowel 270–300 wide — the marks are the pairs of its blade's
// edges 280 apart, in arcs (R 0,6–1,5 m) slanting ±20–60°, 300–700 long, fading at their ends; none upright, none alike; a 1,5 m tile (a
// 500 mm one repeated across a wall as rows of dark spots — 426)
const COAT = [1500, 1500];
function trowelCanvas(col, soft = 0.07) {
  const n = 1024, k = n / 1500, c = canvas(n), g = c.getContext('2d'), hc = canvas(n), h = hc.getContext('2d');
  g.fillStyle = col; g.fillRect(0, 0, n, n); h.fillStyle = '#808080'; h.fillRect(0, 0, n, n);
  const lum = new THREE.Color(col), v0 = 255 * (lum.r + lum.g + lum.b) / 3;
  for (let i = 0; i < 90; i++) { const x = rnd() * n, y = rnd() * n, r = (40 + rnd() * 120) * k * 1.5; blob(h, n, x, y, r, rnd() < 0.5 ? 150 : 105, 0.3); blob(g, n, x, y, r, rnd() < 0.5 ? Math.min(255, v0 + 62) : v0 + 7, soft); }
  for (let i = 0; i < 16; i++) {
    const R = (600 + rnd() * 900) * k, L = (300 + rnd() * 400) * k, tilt = (rnd() < 0.5 ? -1 : 1) * (20 + rnd() * 40) * Math.PI / 180, x0 = rnd() * n, y0 = rnd() * n;
    // (the arc's centre off to one side of its middle; both edges of the blade, 280 apart along its normal)
    const nx = -Math.sin(tilt), ny = Math.cos(tilt), sweep = L / R;
    for (const off of [0, 280 * k]) for (const [dx, dy] of [[0, 0], [n, 0], [-n, 0], [0, n], [0, -n]]) {
      const cx = x0 + nx * (R + off) + dx, cy = y0 + ny * (R + off) + dy, a0 = Math.atan2(-ny, -nx) - sweep / 2;
      // (a soft ridge along the blade's edge: a continuous stroke in short arcs, fading toward both ends; a faint shadow beside it)
      h.lineCap = 'round';
      for (let s2 = 0; s2 < 16; s2++) {
        const u0 = s2 / 16, u1 = (s2 + 1) / 16, w = Math.sin(Math.PI * (u0 + u1) / 2);
        for (const [dr, col2, lw] of [[0, `rgba(150,150,150,${0.16 * w})`, 2.6], [2.4, `rgba(112,112,112,${0.1 * w})`, 2]]) {
          h.strokeStyle = col2; h.lineWidth = lw * (0.6 + 0.4 * w); h.beginPath(); h.arc(cx, cy, R + off + dr, a0 + sweep * u0, a0 + sweep * u1); h.stroke();
        }
      }
    }
  }
  return { n, c, g, hc, h };
}
// the fresh glue: darker, wet
export function glueTex() {
  if (TEX.glue) return TEX.glue;
  const { c, hc } = trowelCanvas('#8f908b');
  return (TEX.glue = { map: asTex(c), normalMap: normalOf(hc, 1.5), roughness: 0.55 });
}
// the base coat on a bare wall: fresh grey cement, darker (on the sun 135–160 sRGB, not the 200 of a white coat)
export function glueBareTex() {
  if (TEX.glueB) return TEX.glueB;
  const { c, hc } = trowelCanvas('#585955');
  return (TEX.glueB = { map: asTex(c), normalMap: normalOf(hc, 1.2), roughness: 0.5 });
}
function strands(ctx, n, col, w, jitter, N = 100) {
  const st = n / N;
  for (let k = 0; k < N; k++) for (const dir of [0, 1]) {
    const p = k * st + (rnd() - 0.5) * jitter;
    ctx.strokeStyle = col(); ctx.lineWidth = w; ctx.beginPath();
    if (dir) { ctx.moveTo(p, 0); ctx.lineTo(p + (rnd() - 0.5) * jitter, n); } else { ctx.moveTo(0, p); ctx.lineTo(n, p + (rnd() - 0.5) * jitter); }
    ctx.stroke();
  }
}
// the mesh pressed into the glue and smoothed over: it shows through faintly
export function meshTex() {
  if (TEX.mesh) return TEX.mesh;
  const { n, c, g, hc, h } = trowelCanvas('#a9aaa4');
  strands(g, n, () => `rgba(200,130,80,${0.07 + rnd() * 0.05})`, 0.8, 0.6, 300);
  strands(h, n, () => 'rgba(150,150,150,0.4)', 0.8, 0.6, 300);
  return (TEX.mesh = { map: asTex(c), normalMap: normalOf(hc, 1.5), roughness: 0.95 });
}
// the loose mesh (rolled out, not pressed in yet): orange strands, see-through
export function looseMeshTex() {
  if (TEX.loose) return TEX.loose;
  // (the realist 405: alkali-resistant facade mesh 5 × 5 mm, a strand 1,0–1,2 mm (flat, impregnated) — 55–65 % open; the warp in pairs
  // (leno weave) 0,5 mm apart; a dull orange, ~#D27A34 ± 8, some strands darker where wetted by the glue. Far off it stays a thin net:
  // the material's hashed alpha keeps the mips' coverage, not thick strands — they made a solid rust-red cloth of the whole house)
  const n = 1024, c = canvas(n), g = c.getContext('2d'), st = n / 100, col = () => { const k = rnd() < 0.18 ? 0.83 : 1, v = (rnd() - 0.5) * 16; return `rgb(${Math.round((210 + v) * k)},${Math.round((122 + v) * k)},${Math.round((52 + v * 0.6) * k)})`; };
  for (let k = 0; k < 100; k++) {
    const p = k * st + (rnd() - 0.5) * 0.8;
    g.strokeStyle = col(); g.lineWidth = 2.2; g.beginPath(); g.moveTo(0, p); g.lineTo(n, p + (rnd() - 0.5) * 0.8); g.stroke();   // weft
    for (const e of [-0.9, 0.9]) { g.strokeStyle = col(); g.lineWidth = 1.1; g.beginPath(); g.moveTo(p + e, 0); g.lineTo(p + e + (rnd() - 0.5) * 0.8, n); g.stroke(); }   // warp, paired
  }
  const t = asTex(c); t.anisotropy = 8; printLogo(c, t, { alpha: 0.7, w: 180, dx: 4000, dy: 4000, y0: 52 });
  return (TEX.loose = { map: t });
}
// a smooth wet coat of the plaster (before the float): the colour, the trowel's sweeps
export function wetTex(colour) {
  const key = 'wet' + colour; if (TEX[key]) return TEX[key];
  const { c, hc } = trowelCanvas(PLASTER_COLOURS[colour][1], 0.05);
  return (TEX[key] = { map: asTex(c), normalMap: normalOf(hc, 1.2), roughness: 0.5 });
}

// ---- the thin-coat plaster (a 500 mm tile): the height is the same for every colour ------------
function plasterHeight(kind) {
  const key = 'h' + kind; if (TEX[key]) return TEX[key];
  const n = 512, hc = canvas(n), h = hc.getContext('2d');
  h.fillStyle = '#808080'; h.fillRect(0, 0, n, n);
  // the fine sand of the mix
  for (let i = 0; i < 26000; i++) { h.fillStyle = grey(0.45 + rnd() * 0.2); const r = 0.6 + rnd() * 1.2; h.fillRect(rnd() * n, rnd() * n, r, r); }
  if (kind === 'bark') {
    // короед: the grains (2,5 mm) rolled by the float leave grooves — here up and down,
    // a little slanted, each a dark furrow with a lip
    for (let i = 0; i < 850; i++) {
      const x = rnd() * n, y = rnd() * n, l = 14 + rnd() * 34, a = Math.PI / 2 + (rnd() - 0.5) * 0.45, w = 2.4 + rnd() * 2;
      for (const ox of [-n, 0, n]) for (const oy of [-n, 0, n]) {
        h.save(); h.translate(x + ox, y + oy); h.rotate(a);
        h.fillStyle = 'rgba(0,0,0,0.95)'; h.beginPath(); h.ellipse(0, 0, l / 2, w / 2, 0, 0, 6.28); h.fill();
        h.fillStyle = 'rgba(170,170,170,0.5)'; h.beginPath(); h.ellipse(l / 2 + 1, 0, 2, w / 2 + 0.5, 0, 0, 6.28); h.fill();
        h.restore();
      }
    }
  } else {
    // шуба: the mix thrown on — bumps of 2–6 mm, close together
    for (let i = 0; i < 9000; i++) blob(h, n, rnd() * n, rnd() * n, 2 + rnd() * 4.5, 230, 0.5 + rnd() * 0.4);
    for (let i = 0; i < 2500; i++) blob(h, n, rnd() * n, rnd() * n, 2 + rnd() * 3, 40, 0.4);
  }
  return (TEX[key] = hc);
}
export function plasterTex(kind, colour) {
  const key = kind + colour; if (TEX[key]) return TEX[key];
  const hc = plasterHeight(kind), n = hc.width, c = canvas(n), g = c.getContext('2d'), col = PLASTER_COLOURS[colour][1];
  g.fillStyle = col; g.fillRect(0, 0, n, n);
  // the colour follows the relief a little (the hollows hold the dust, the tops catch the light)
  g.globalAlpha = kind === 'bark' ? 0.11 : 0.2;   // (a groove is the same mortar in its own shade: 25–50 darker on the sun, 10–20 in the shade — black, it read as fur: the realist, 426)
  g.globalCompositeOperation = 'multiply'; g.drawImage(hc, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
  for (let i = 0; i < 4000; i++) { g.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)'; g.fillRect(rnd() * n, rnd() * n, 1.2, 1.2); }
  bake(c, hc, kind === 'bark' ? 0.35 : 1.1, kind === 'bark' ? 0.14 : 0.35);
  return (TEX[key] = { map: asTex(c), normalMap: normalOf(hc, kind === 'bark' ? 4.5 : 8), roughness: 0.97 });
}

// ---- the panels (a 1 m tile) ----------------------------------------------------------------
// the relief in the colour too: lit from the top left over the height (k: how strong), the
// hollows darker (they hold the shadow) — so the stone, the clinker, the plaster read in any light
function bake(c, hc, k, ao = 0.35) {
  const n = c.width, g = c.getContext('2d'), img = g.getImageData(0, 0, n, n), H = hc.getContext('2d').getImageData(0, 0, n, n).data;
  const h = (x, y) => H[(((y + n) % n) * n + ((x + n) % n)) * 4] / 255;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const v = h(x, y), lit = 1 + k * ((h(x - 2, y - 2) - h(x + 2, y + 2))), occ = 1 - ao * Math.max(0, 0.5 - v) * 2, f = Math.max(0.2, lit * occ), i = (y * n + x) * 4;
    img.data[i] = Math.min(255, img.data[i] * f); img.data[i + 1] = Math.min(255, img.data[i + 1] * f); img.data[i + 2] = Math.min(255, img.data[i + 2] * f);
  }
  g.putImageData(img, 0, 0);
}
function woodTex(cols) {
  const n = 512, c = canvas(n), g = c.getContext('2d'), hc = canvas(n), h = hc.getContext('2d');
  h.fillStyle = '#808080'; h.fillRect(0, 0, n, n);
  // boards 140 mm with a 10 mm gap (×5,12 px), each its own tone, the grain along
  const bw = 140 * 0.512, gap = 10 * 0.512;
  for (let y = 0, k = 0; y < n; y += bw + gap, k++) {
    const t = 0.85 + rnd() * 0.3, base = shade(cols[0], t);
    g.fillStyle = base; g.fillRect(0, y, n, bw);
    for (let i = 0; i < 70; i++) {
      const yy = y + rnd() * bw, amp = 1 + rnd() * 3, ph = rnd() * 6, fr = 0.004 + rnd() * 0.01;
      g.strokeStyle = shade(cols[1], 0.8 + rnd() * 0.4) + (rnd() < 0.5 ? '55' : '88'); g.lineWidth = 0.6 + rnd() * 1.2; g.beginPath();
      for (let x = 0; x <= n; x += 8) { const yv = Math.min(y + bw - 1, Math.max(y + 1, yy + Math.sin(x * fr + ph) * amp)); x ? g.lineTo(x, yv) : g.moveTo(x, yv); }
      g.stroke();
      h.strokeStyle = 'rgba(110,110,110,0.5)'; h.lineWidth = 0.8; h.beginPath(); for (let x = 0; x <= n; x += 8) { const yv = yy + Math.sin(x * fr + ph) * amp; x ? h.lineTo(x, yv) : h.moveTo(x, yv); } h.stroke();
    }
    // the ends of the boards (staggered)
    const xe = ((k * 0.37) % 1) * n; g.fillStyle = shade(cols[1], 0.6); g.fillRect(xe, y, 2, bw); h.fillStyle = '#303030'; h.fillRect(xe, y, 2, bw);
    // the gap: dark, deep
    g.fillStyle = '#1d1712'; g.fillRect(0, y + bw, n, gap); h.fillStyle = '#101010'; h.fillRect(0, y + bw, n, gap);
    h.fillStyle = '#a8a8a8'; h.fillRect(0, y, n, 2); h.fillStyle = '#5a5a5a'; h.fillRect(0, y + bw - 2, n, 2);
  }
  bake(c, hc, 0.8, 0.5);
  return { map: asTex(c), normalMap: normalOf(hc, 5), roughness: 0.75 };
}
function stoneTex(cols) {
  // flat stones (a jittered Voronoi, wrapped), mortar between
  const n = 512, k = 8, cell = n / k, pts = [];
  for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) pts.push([(i + 0.15 + rnd() * 0.7) * cell, (j + 0.15 + rnd() * 0.7) * cell * 1, rnd()]);
  const c = canvas(n), g = c.getContext('2d'), img = g.createImageData(n, n), hc = canvas(n), hg = hc.getContext('2d'), himg = hg.createImageData(n, n);
  const pc = cols.map((h) => ({ r: parseInt(h.slice(1, 3), 16) / 255, g: parseInt(h.slice(3, 5), 16) / 255, b: parseInt(h.slice(5, 7), 16) / 255 }));   // (sRGB, as drawn)
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const ci = Math.floor(x / cell), cj = Math.floor(y / cell); let d1 = 1e9, d2 = 1e9, best = null;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const ii = (ci + di + k) % k, jj = (cj + dj + k) % k, p = pts[jj * k + ii];
      const px = p[0] + (ci + di - ii) * cell, py = p[1] + (cj + dj - jj) * cell, d = Math.hypot((x - px) * 0.6, y - py);
      if (d < d1) { d2 = d1; d1 = d; best = p; } else if (d < d2) d2 = d;
    }
    const edge = d2 - d1, i4 = (y * n + x) * 4, joint = edge < 4.5;
    // each stone its own tone, darker to its edge (the split face rounds off)
    const col = pc[Math.floor(best[2] * pc.length)], f = (0.9 + ((best[2] * 7.3) % 1) * 0.18) * (0.9 + Math.min(edge, 14) / 14 * 0.1) + (rnd() - 0.5) * 0.07;
    const hv = joint ? 0.12 : Math.min(1, 0.42 + Math.sqrt(Math.min(edge, 22) / 22) * 0.45 + best[2] * 0.08 + (rnd() - 0.5) * 0.06);
    if (joint) { const j = 70 + rnd() * 20; img.data[i4] = j; img.data[i4 + 1] = j * 0.97; img.data[i4 + 2] = j * 0.92; }
    else { img.data[i4] = col.r * 255 * f; img.data[i4 + 1] = col.g * 255 * f; img.data[i4 + 2] = col.b * 255 * f; }
    img.data[i4 + 3] = 255; himg.data[i4] = himg.data[i4 + 1] = himg.data[i4 + 2] = hv * 255; himg.data[i4 + 3] = 255;
  }
  g.putImageData(img, 0, 0); hg.putImageData(himg, 0, 0);
  // the split face: a few layers of the stone
  for (let i = 0; i < 2600; i++) { const x = rnd() * n, y = rnd() * n, v = rnd() < 0.5 ? 210 : 50; hg.fillStyle = `rgba(${v},${v},${v},0.22)`; hg.fillRect(x, y, 3 + rnd() * 12, 1 + rnd() * 2); }
  for (let i = 0; i < 9000; i++) { const v = rnd() < 0.5 ? 255 : 0; g.fillStyle = `rgba(${v},${v},${v},${0.04 + rnd() * 0.06})`; g.fillRect(rnd() * n, rnd() * n, 1 + rnd() * 2, 1 + rnd() * 2); }
  bake(c, hc, 1.6, 0.55);
  return { map: asTex(c), normalMap: normalOf(hc, 7), roughness: 0.92 };
}
function brickTex(cols) {
  // clinker 240 × 71, joints 10 mm (recessed), the courses staggered by half; each brick its
  // own shade and a rough fired face, the edges eased
  const n = 512, sc = 0.512, L = 250 * sc, H = 81 * sc, j = 10 * sc, c = canvas(n), g = c.getContext('2d'), hc = canvas(n), h = hc.getContext('2d');
  g.fillStyle = '#7d7a74'; g.fillRect(0, 0, n, n); h.fillStyle = '#202020'; h.fillRect(0, 0, n, n);
  for (let i = 0; i < 6000; i++) { g.fillStyle = `rgba(0,0,0,${rnd() * 0.25})`; g.fillRect(rnd() * n, rnd() * n, 1.5, 1.5); }
  for (let r = 0, y = 0; y < n; r++, y += H) for (let x = (r % 2) * L / 2 - L; x < n; x += L) {
    const col = shade(cols[Math.floor(rnd() * cols.length)], 0.8 + rnd() * 0.35), w = L - j, hh = H - j, up = 0.62 + rnd() * 0.1;
    g.fillStyle = col; g.fillRect(x, y, w, hh);
    // the eased edges: a ramp of 3 px round the face
    for (let e = 0; e < 4; e++) { const v = Math.round((0.3 + (up - 0.3) * (e + 1) / 4) * 255); h.fillStyle = `rgb(${v},${v},${v})`; h.fillRect(x + e, y + e, w - 2 * e, hh - 2 * e); }
    // the fired face: pits, darker flecks (the iron in the clay), a lighter skin here and there
    for (let i = 0; i < 70; i++) { const px = x + 4 + rnd() * (w - 8), py = y + 4 + rnd() * (hh - 8), v = Math.round((up - 0.08 + rnd() * 0.16) * 255); h.fillStyle = `rgb(${v},${v},${v})`; h.fillRect(px, py, 1 + rnd() * 3, 1 + rnd() * 2); }
    for (let i = 0; i < 45; i++) { g.fillStyle = `rgba(${rnd() < 0.7 ? '20,10,5' : '255,235,200'},${0.06 + rnd() * 0.14})`; g.fillRect(x + rnd() * w, y + rnd() * hh, 1 + rnd() * 3, 1 + rnd() * 2); }
    const sh = g.createLinearGradient(x, y, x, y + hh); sh.addColorStop(0, 'rgba(255,255,255,0.06)'); sh.addColorStop(1, 'rgba(0,0,0,0.1)'); g.fillStyle = sh; g.fillRect(x, y, w, hh);
  }
  bake(c, hc, 1.3, 0.6);
  return { map: asTex(c), normalMap: normalOf(hc, 6), roughness: 0.62 };
}
// one panel of a ventilated facade, its whole face (uv 0…1 over the panel): the open joint round it
// (half of it on each side: dark, the subframe's black rail behind), and what holds it —
//   porc – porcelain stoneware: the body of the tile (a stone or concrete look), the clips
//          (кляммеры) showing in the joints top and bottom;
//   fc   – fibre cement boards: painted through, a fine mottle; riveted to the rails (the rivets
//          painted to match, 30 mm in from the edges, 400 mm apart);
//   hpl  – compact laminate: a smooth decor (wood or plain), a little gloss; riveted;
//   cas  – metal cassettes: folded steel, the face flat, its edges turned in (a bright arris along
//          the top, a shadow under), hung on hooks — no fixings seen; the joints wider.
// the photographs of the materials (ambientCG, CC0 — CREDITS.md): a porcelain slab printed from
// the stone / the concrete, a wood decor under the HPL overlay, the weathered corten; fibre cement:
// its fibrous face, tinted to the colour. (Each piece of the pattern a window of the photo, ~1,6 m.)
const PHOTO = {
  'porc:concrete': 'facade/porc_concrete', 'porc:anthracite': 'facade/porc_anthracite', 'porc:marble': 'facade/porc_marble', 'porc:nero': 'facade/porc_nero', 'porc:travertine': 'travertine',
  'porc:granite': 'facade/porc_granite', 'porc:terrazzo': 'facade/porc_terrazzo', 'hpl:oak': 'facade/hpl_oak', 'hpl:walnut': 'facade/hpl_walnut', 'hpl:wenge': 'facade/hpl_wenge', 'cas:corten': 'facade/cas_corten',
};
const photoOf = (key) => PHOTO[key] || (key.startsWith('fc:') ? 'facade/fc_fibre' : null);
const _img = {};
function photo(path, cb) {
  if (typeof Image === 'undefined') return;
  const P = _img[path] || (_img[path] = { img: null, wait: [] });
  if (P.img) { cb(P.img); return; }
  P.wait.push(cb);
  if (P.wait.length > 1) return;
  const im = new Image(); im.onload = () => { P.img = im; for (const f of P.wait.splice(0)) f(im); }; im.onerror = () => { P.wait.length = 0; }; im.src = `assets/textures/${path}/col.jpg`;
}
function ventTex(kind, cols, mod, key, img = null) {
  const W = 512, H = Math.round(W * mod[1] / mod[0]), c = canvas(W, H), g = c.getContext('2d'), hc = canvas(W, H), h = hc.getContext('2d');
  const px = W / mod[0], j = Math.max(2.2, (kind === 'cas' ? 15 : 10) * px / 2);   // half a joint
  const r = rnd, col = (i, f = 1) => shade(cols[i % cols.length], f);
  g.fillStyle = col(0); g.fillRect(0, 0, W, H); h.fillStyle = '#9a9a9a'; h.fillRect(0, 0, W, H);
  if (img) {
    // the photo: a window of it the size of the panel (it covers ~1,6 m), the same one each time
    const sw = Math.min(img.width, img.width * mod[0] / 1600), sh = sw * H / W, sx = (img.width - sw) * 0.37, sy = (img.height - sh) * 0.61;
    if (kind === 'fc') { try { g.filter = 'grayscale(1) contrast(0.55) brightness(1.35)'; } catch { /* no filters */ } }
    g.drawImage(img, sx, sy, sw, sh, 0, 0, W, H);
    g.filter = 'none';
    if (kind === 'fc') { g.globalCompositeOperation = 'multiply'; g.fillStyle = col(0); g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'source-over'; }
  } else if (kind === 'porc') {
    if (/marble/.test(key)) {
      // veins: long soft curves, a few sharper ones, the grey of the stone
      for (let v = 0; v < 9; v++) {
        let x = r() * W, y = r() * H, a = r() * 6.28; g.strokeStyle = col(v % 3 ? 1 : 2, 0.95 + r() * 0.1) + (v % 3 ? '55' : '99'); g.lineWidth = v % 3 ? 2 + r() * 4 : 0.8 + r() * 1.2; g.beginPath(); g.moveTo(x, y);
        for (let k = 0; k < 60; k++) { a += (r() - 0.5) * 0.5; x += Math.cos(a) * 9; y += Math.sin(a) * 9; g.lineTo(x, y); }
        g.stroke();
      }
    } else if (/travertine/.test(key)) {
      for (let y = 0; y < H; y += 2 + r() * 5) { g.fillStyle = col(1 + Math.floor(r() * 2), 0.95 + r() * 0.1) + '44'; g.fillRect(0, y, W, 1 + r() * 3); }
      for (let i = 0; i < 260; i++) { const x = r() * W, y = r() * H, w = 3 + r() * 14; g.fillStyle = 'rgba(80,65,45,0.35)'; g.fillRect(x, y, w, 1 + r() * 1.5); h.fillStyle = '#707070'; h.fillRect(x, y, w, 1.5); }
    } else {
      // concrete: blotches, the shuttering's marks, pores; anthracite: a fine speckle
      for (let i = 0; i < 70; i++) { const x = r() * W, y = r() * H, rr = 20 + r() * 70, gr = g.createRadialGradient(x, y, 0, x, y, rr), k = r() < 0.5 ? '0,0,0' : '255,255,255'; gr.addColorStop(0, `rgba(${k},${0.03 + r() * 0.05})`); gr.addColorStop(1, `rgba(${k},0)`); g.fillStyle = gr; g.fillRect(x - rr, y - rr, 2 * rr, 2 * rr); }
      for (let i = 0; i < (/anthracite/.test(key) ? 5000 : 900); i++) { const x = r() * W, y = r() * H, d = r() < 0.5; g.fillStyle = d ? 'rgba(0,0,0,0.25)' : 'rgba(255,255,255,0.12)'; g.fillRect(x, y, 1, 1); if (d && r() < 0.3) { h.fillStyle = '#6a6a6a'; h.fillRect(x, y, 1.2, 1.2); } }
    }
  } else if (kind === 'hpl' && cols.length > 1) {
    // a wood decor printed under the overlay: straight grain along the panel, a few figure lines
    for (let i = 0; i < 160; i++) { const y = r() * H, a = 0.5 + r() * 2, ph = r() * 6, fr = 0.004 + r() * 0.008; g.strokeStyle = col(1, 0.85 + r() * 0.3) + (r() < 0.5 ? '40' : '70'); g.lineWidth = 0.6 + r() * 1.4; g.beginPath(); for (let x = 0; x <= W; x += 8) { const yv = y + Math.sin(x * fr + ph) * a; x ? g.lineTo(x, yv) : g.moveTo(x, yv); } g.stroke(); }
  } else if (/corten/.test(key)) {
    for (let i = 0; i < 2600; i++) { const x = r() * W, y = r() * H, rr = 1 + r() * 7; g.fillStyle = col(1 + Math.floor(r() * 2), 0.8 + r() * 0.4) + '66'; g.beginPath(); g.arc(x, y, rr, 0, 6.3); g.fill(); h.fillStyle = `rgba(${r() < 0.5 ? 170 : 120},${r() < 0.5 ? 170 : 120},${r() < 0.5 ? 170 : 120},0.25)`; h.fillRect(x, y, rr, rr); }
    for (let i = 0; i < 25; i++) { const x = r() * W; g.fillStyle = 'rgba(70,30,10,0.12)'; g.fillRect(x, H * 0.6 + r() * H * 0.3, 2 + r() * 5, H); }   // (streaks run down)
  } else {
    // painted / laminated: a fine even mottle
    for (let i = 0; i < 4000; i++) { const v = r() < 0.5 ? '0,0,0' : '255,255,255'; g.fillStyle = `rgba(${v},${0.015 + r() * 0.03})`; g.fillRect(r() * W, r() * H, 1 + r() * 3, 1 + r() * 3); }
  }
  if (kind === 'cas') {
    // the turned-in edges: the arris catches the light along the top, a shadow along the bottom
    const e = 10 * px; let gr = g.createLinearGradient(0, j, 0, j + e); gr.addColorStop(0, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, j, W, e);
    gr = g.createLinearGradient(0, H - j - e, 0, H - j); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.4)'); g.fillStyle = gr; g.fillRect(0, H - j - e, W, e);
    h.fillStyle = '#7a7a7a'; h.fillRect(j, j, W - 2 * j, 4); h.fillRect(j, H - j - 4, W - 2 * j, 4); h.fillRect(j, j, 4, H - 2 * j); h.fillRect(W - j - 4, j, 4, H - 2 * j);
  }
  if (kind === 'fc' || kind === 'hpl') {
    // the rivets: a domed head 12 mm, the colour of the panel, a ring of shadow
    const rv = 6 * px, inset = 30 * px, nx = Math.max(2, Math.round(mod[0] / 400) + 1), ny = Math.max(2, Math.round(mod[1] / 400) + 1);
    for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) {
      if (iy > 0 && iy < ny - 1 && ix > 0 && ix < nx - 1) continue;
      const x = inset + (W - 2 * inset) * ix / (nx - 1), y = inset + (H - 2 * inset) * iy / (ny - 1);
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.arc(x + 0.8, y + 0.8, rv + 0.6, 0, 6.3); g.fill();
      g.fillStyle = col(0, 1.06); g.beginPath(); g.arc(x, y, rv, 0, 6.3); g.fill();
      const hg = h.createRadialGradient(x, y, 0, x, y, rv); hg.addColorStop(0, '#d0d0d0'); hg.addColorStop(1, '#9a9a9a'); h.fillStyle = hg; h.beginPath(); h.arc(x, y, rv, 0, 6.3); h.fill();
    }
  }
  // the open joint round the panel (half of it): the black rail behind
  g.fillStyle = '#121314'; g.fillRect(0, 0, W, j); g.fillRect(0, H - j, W, j); g.fillRect(0, 0, j, H); g.fillRect(W - j, 0, j, H);
  h.fillStyle = '#101010'; h.fillRect(0, 0, W, j); h.fillRect(0, H - j, W, j); h.fillRect(0, 0, j, H); h.fillRect(W - j, 0, j, H);
  if (kind === 'porc') {
    // the clips: stainless tabs in the horizontal joints, a fifth in from each end, holding the tile's edges
    for (const fx of [0.18, 0.82]) for (const y of [0, H - j]) { const x = W * fx - 9 * px; g.fillStyle = '#8a8e92'; g.fillRect(x, y, 18 * px, j); h.fillStyle = '#a0a0a0'; h.fillRect(x, y, 18 * px, j); }
  }
  bake(c, hc, 0.6, 0.3);
  const t = asTex(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  // (the cassettes powder coated: hardly a metal to look at — but the silver, a metallic paint)
  const met = kind === 'cas' && !/corten/.test(key) ? (/silver/.test(key) ? 0.5 : 0.12) : 0, rough = kind === 'porc' ? (/marble/.test(key) ? 0.32 : 0.62) : kind === 'hpl' ? 0.42 : kind === 'cas' ? (met ? 0.45 : 0.85) : 0.82;
  return { map: t, normalMap: normalOf(hc, 3), roughness: rough, metalness: met };
}
export function panelTex(key) {
  if (TEX[key]) return TEX[key];
  const [, kind, cols] = PANELS[key];
  if (MOD[kind]) {
    const t = (TEX[key] = ventTex(kind, cols, MOD[kind], key)), ph = photoOf(key);
    // (drawn at once from the colours; the photo put in when it has come)
    if (ph) photo(ph, (im) => { const q = ventTex(kind, cols, MOD[kind], key, im); t.map.image = q.map.image; t.map.needsUpdate = true; t.normalMap.image = q.normalMap.image; t.normalMap.needsUpdate = true; });
    return t;
  }
  return (TEX[key] = kind === 'wood' ? woodTex(cols) : kind === 'stone' ? stoneTex(cols) : brickTex(cols));
}

// a material for a finish: { kind: 'plaster', tex: 'bark'|'fur', col } | { kind: 'panel', key };
// the tile: 500 mm for the plaster, 1 m for the panels (the uv in mm)
export function facadeMat(f) {
  const t = f.kind === 'eps' ? epsTex() : f.kind === 'mesh' ? meshTex() : f.kind === 'plaster' ? plasterTex(f.tex, f.col) : panelTex(f.key);
  return new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.normalMap, roughness: t.roughness, metalness: 0 });
}
export const tileOf = (f) => (f.kind === 'eps' ? [1000, 500] : f.kind === 'panel' ? [1000, 1000] : f.kind === 'mesh' ? COAT : [500, 500]);

// ---- the faces: the outside of each line of wall ----------------------------------------------
// A face: the outer plane of a line of masonry (its units' far side, away from the middle of
// the house), along it a (model, a = x·u), up it y; a point off the wall by `off` (model):
// W(a, y, off). The ends meet the faces round the corners at their planes; one of the two
// at a corner (the one along x) runs on past it by the thickness of what is on it, so the
// insulation and the coats wrap the corner. The openings are holes [a0, y0, a1, y1].
const S = 1 / 1000 / MODEL_SCALE, MM = (v) => v * S;
export const CELL = MM(50);   // the grid the coats are spread on (the spatula's dabs)
export const OFF = { eps: MM(100), glue: MM(103), loose: MM(106), emb: MM(105), wet: MM(108), fin: MM(108), pan: MM(120), mw: MM(100), mb: MM(101), rl: MM(145), vent0: MM(167), vent: MM(177) };
export const LAYERS = [['eps', 'Утеплитель'], ['glue', 'Клей'], ['mesh', 'Сетка'], ['emb', 'Вдавить сетку'], ['pl', 'Штукатурка'], ['fl', 'Затирка'], ['pan', 'Панели']];
// the ventilated facade (НВФ), as it goes up on site: brackets dowelled to the wall on the rails'
// lines; mineral wool slabs 1000 × 600 × 100 between them, two plate dowels each; the windproof
// membrane over the wool (rolls 1.5 m, 100 laps); the aluminium rails (T at the panels' joints,
// L between) on the brackets; the panels riveted / clipped / hung on the rails (a 40 mm air gap
// behind them, the joints open)
export const VLAYERS = [['br', 'Кронштейны'], ['mw', 'Минвата'], ['mb', 'Мембрана'], ['rl', 'Направляющие'], ['vp', 'Панели']];
export const VENT_SUB = { col: 600, row: 800, row0: 300, mwL: 1000, mwW: 600, mbW: 1500, mbLap: 100 };

const across = (b, nx, nz) => Math.abs(b.hl * (b.ux * nx + b.uz * nz)) + Math.abs(b.hw * (-b.uz * nx + b.ux * nz));
// The faces of a frame of columns (the owner, 2026-12-03: «чтобы столбы облицовывались так же как стены, чтобы идеально было»): each side
// of a slab laid on columns (piles ≥ 3) with no masonry along it — one face in the plane of the slab's edge, from the storey's floor (its
// columns' feet) up to the slab's top; the glazing between the columns (findOpenings' bays, findCorners' frame corners) its holes. The
// columns stand back from that plane by the slab's overhang: `deep` [[a0, y0, a1, y1, depth]] — there the insulation goes on twice as thick
// (a first layer of the same boards / wool behind, the realist: one plane for the whole facade, the edge + 108); the reveals run in from
// the plane to the frames (`rev`), 33 thick (20 of insulation + the coat, onto the frame 21 past the 12 joint).
function frameFaces(app, units, opens, faces) {
  const cols = app.objects.all('column').filter((r) => fillOf(r) > 0.5 && Math.hypot(r.tilt?.[0] || 0, r.tilt?.[1] || 0) < 0.01 && !secOf(r).pile);
  if (cols.length < 3) return;
  const corners = findCorners(app).filter((c) => c.frame), bays = opens.filter((o) => o.cols && !o.corner);
  for (const sl of app.objects.all('belt')) {
    if (!(sl.fill > 0.3) || !(sl.piles >= 3)) continue;
    const mine = cols.filter((r) => Math.abs(colTop(r) - sl.top) < MM(100) && beltContains(sl, r.x, r.z));
    if (mine.length < 3) continue;
    const ux = sl.u[0], uz = sl.u[1], vx = -uz, vz = ux, P = plan(sl);
    let i0 = Infinity, i1 = -Infinity, j0 = Infinity, j1 = -Infinity;
    for (let k = 0; k < sl.ni * sl.nj; k++) if (P.index[k] >= 0) { const i = k % sl.ni, j = (k / sl.ni) | 0; i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j); }
    if (!Number.isFinite(i0)) continue;
    const S0 = i0 * sl.c, S1 = (i1 + 1) * sl.c, T0 = j0 * sl.c, T1 = (j1 + 1) * sl.c, W2 = (s, t) => [sl.o[0] + ux * s + vx * t, sl.o[1] + uz * s + vz * t];
    const yC = Math.min(...mine.map((r) => r.y0)), y1 = sl.top + sl.H;
    // (a slab on short columns / piles — a crawl space under it: the coats on its edge only, from its underside, on a starter track; the
    // void under it open — the piles seen; the realist: insulation glued to nothing over the void «hangs»)
    const crawl = sl.top - yC < MM(1800), y0 = crawl ? sl.top : yC;
    // (nothing on it — its top the building's: the coat turned over the insulation's top, onto the slab)
    const capTop = !cols.some((r) => Math.abs(r.y0 - y1) < MM(60) && beltContains(sl, r.x, r.z)) && !units.some((u) => Math.abs(u.bot - y1) < MM(80) && beltContains(sl, u.x, u.z));
    // the four sides: two corners each, the outward direction
    for (const [A, B, out] of [[W2(S0, T0), W2(S0, T1), [-ux, -uz]], [W2(S1, T0), W2(S1, T1), [ux, uz]], [W2(S0, T0), W2(S1, T0), [-vx, -vz]], [W2(S0, T1), W2(S1, T1), [vx, vz]]]) {
      let fu = [B[0] - A[0], B[1] - A[1]]; const L = Math.hypot(...fu); fu = [fu[0] / L, fu[1] / L];
      if (fu[0] < -1e-6 || (Math.abs(fu[0]) < 1e-6 && fu[1] < 0)) fu = [-fu[0], -fu[1]];
      const nx = -fu[1], nz = fu[0], sg = out[0] * nx + out[1] * nz > 0 ? 1 : -1, Pp = A[0] * nx + A[1] * nz;
      const al = (x, z) => x * fu[0] + z * fu[1], dIn = (x, z) => (Pp - (x * nx + z * nz)) * sg;   // (how far in from the plane)
      const a0 = Math.min(al(...A), al(...B)), a1 = Math.max(al(...A), al(...B));
      // (masonry along it: the walls' own faces — not this one)
      if (units.some((u) => { const d = dIn(u.x, u.z), a = al(u.x, u.z); return d > -MM(50) && d < MM(700) && a > a0 && a < a1 && u.top > y0 && u.bot < y1; })) continue;
      const near = mine.filter((r) => { const d = dIn(r.x, r.z), h = MM(secOf(r).a) / 2; return d - h > -MM(20) && d - h < MM(400); });
      if (!near.length && !crawl) continue;   // (a slab on piles: its edge all round, the one past the piles too — the front under the glass was left bare)
      // (a column at the slab's corner, back from both edges by the overhang: the coats fill the corner — its first layer out to the face's
      // end, no strip of air between the column and the corner)
      const toEnd = (lo, hi) => [lo - a0 < MM(150) ? a0 : lo, a1 - hi < MM(150) ? a1 : hi];
      const deep = crawl ? [] : near.map((r) => { const h = MM(secOf(r).a) / 2, a = al(r.x, r.z), d = dIn(r.x, r.z) - h, [lo, hi] = toEnd(a - h, a + h); return [lo, r.y0, hi, colTop(r), Math.max(0, d)]; }).filter((q) => q[4] > MM(5));
      // what the coats are fixed to: the slab's edge, the columns (the brackets of a ventilated facade only there, 50 off their edges)
      const solid = [[a0, sl.top, a1, y1], ...(crawl ? [] : near.map((r) => { const h = MM(secOf(r).a) / 2, a = al(r.x, r.z); return [a - h, r.y0, a + h, colTop(r)]; }))];
      const colAx = crawl ? [] : near.map((r) => al(r.x, r.z));
      const holes = [];
      let rev = null;
      for (const o of crawl ? [] : bays) {
        const d = dIn(o.x, o.z), oa = Math.cos(o.yaw) * fu[0] - Math.sin(o.yaw) * fu[1];
        if (Math.abs(Math.abs(oa) - 1) > 0.02 || d < 0 || d > MM(1200) || o.y0 < y0 - MM(200) || Math.abs(o.y1 - sl.top) > MM(150)) continue;   // (this storey's: its head at this slab's underside)
        const m = al(o.x, o.z), w = MM(o.w) / 2;
        holes.push([m - w, o.y0, m + w, o.y1, 1, { lo: true, hi: true }]);
        rev = rev ?? d - (MM(o.t) / 2 - MM(70));
      }
      for (const c of crawl ? [] : corners) {
        for (const [dv, w, other] of [[c.dA, c.wA, c.dB], [c.dB, c.wB, c.dA]]) {
          if (Math.abs(Math.abs(dv[0] * fu[0] + dv[1] * fu[1]) - 1) > 0.02) continue;
          const d = dIn(c.O[0], c.O[1]);
          if (d < -MM(20) || d > MM(800) || c.y0 < y0 - MM(200) || Math.abs(c.y1 - sl.top) > MM(150)) continue;
          const e0 = al(c.O[0], c.O[1]), e1 = al(c.O[0] + dv[0] * MM(w), c.O[1] + dv[1] * MM(w)), lo = Math.min(e0, e1), hi = Math.max(e0, e1);
          // (the corner's end runs out to the face's end — glass to glass round the corner, no reveal there; the column's end has one)
          const atLo = e0 < e1, A0 = atLo ? Math.min(lo, a0) - MM(400) : lo, A1 = atLo ? hi : Math.max(hi, a1) + MM(400);   // (past the face's end: its coats wrap round the corner by their thickness — not in front of the glass)
          holes.push([A0, c.y0, A1, c.y1, 1, { lo: !atLo, hi: atLo }]);
          rev = rev ?? d + MM(70);
          void other;
        }
      }
      // (between the columns, under the slab, where no glazing is: air — no coats there (a bay not an opening yet, the overhang past the last column))
      if (!crawl) {
        const iv = [...solid.slice(1).map((q) => toEnd(q[0], q[2])), ...holes.map((h) => [h[0], h[2]])].sort((p, q) => p[0] - q[0]);
        let at = a0; for (const [p, q] of iv) { if (p > at + MM(20)) holes.push([at, y0, p, sl.top, 0]); at = Math.max(at, q); }
        if (a1 > at + MM(20)) holes.push([at, y0, a1, sl.top, 0]);
      }
      faces.push({ ux: fu[0], uz: fu[1], nx, nz, sg, P: Pp, a0, a1, y0, y1, holes, hw: MM(100), wrap0: false, wrap1: false, ledge: crawl, ru: Math.sign(fu[0] * sg * nz - fu[1] * sg * nx) || 1,
        frame: true, deep, solid, colAx, slabY: [sl.top, y1], capTop, rev: rev ?? MM(170), revT: MM(33), revH: MM(25) });
    }
  }
}
// the slab over a recessed window (365): its soffit at the window's head, its edge out from the glass; the edge fascia («Кант перекрытий»)
// with its soffit over it, if laid — then the facade does not clad that edge (one package, the realist 380). A straight glazing only.
function recessSlab(objects, w) {
  if (w.corner) return null;
  const out = [Math.sin(w.yaw), Math.cos(w.yaw)], head = w.y + MM(w.h), at = (d) => [w.x + out[0] * d, w.z + out[1] * d];
  const b = objects.all('belt').find((q) => q.fill > 0.3 && !q.lform && Math.abs(q.top - head) < MM(80) && beltContains(q, ...at(MM(50))));
  if (!b) return null;
  let d = MM(50); while (d < MM(6000) && beltContains(b, ...at(d + MM(10)))) d += MM(10);
  const edge = at(d), kant = objects.all('rail').some((q) => q.fascia && q.slab === b.id && q.soffit?.length && q.out[0] * out[0] + q.out[1] * out[1] > 0.99);
  return { b, bot: b.top, top: b.top + b.H, out, edge, depth: d, kant };
}
// over a recessed window, no edge fascia: the slab's edge and the wall ends' tops under it — one face in their plane from under the
// recess's ceiling package (the soffit − 108) to the top of the slab, the width of both ends (its corners with the walls' faces as any);
// the ends below it; and the ceiling of the recess — a face of its own, laid flat (F.M: its frame turned to the soffit): from the frame
// (25 on over its trim) out to the slab's edge, from cheek to cheek (its boards over the cheeks' tops: they stop under it)
function overRecess(faces, w, SL, ends, capTop) {
  const E = ends[0], fu = [E.ux, E.uz], nx = E.nx, nz = E.nz, sg = E.sg;
  const a0 = Math.min(...ends.map((q) => q.a0)), a1 = Math.max(...ends.map((q) => q.a1)), Pend = Math.max(...ends.map((q) => q.P * sg)) * sg;
  const Pslab = SL.edge[0] * nx + SL.edge[1] * nz, dd = (Pslab - Pend) * sg, y0 = SL.bot - OFF.fin, y1 = SL.top;
  // (the slab's edge behind the ends' plane: a first layer on it; out of it by more than a hair — the face on the slab's edge)
  const P = dd > MM(2) ? Pslab : Pend, deep = dd < -MM(2) && dd > -OFF.eps - MM(20) ? [[a0, SL.bot, a1, y1, -dd]] : [];
  faces.push({ ux: fu[0], uz: fu[1], nx, nz, sg, P, a0, a1, y0, y1, holes: [], hw: MM(150), wrap0: false, wrap1: false, ledge: false, deep, solid: [[a0, SL.bot, a1, y1]],
    ru: Math.sign(fu[0] * sg * nz - fu[1] * sg * nx) || 1, overOpen: SL.b.id, noUp: true, capTop });
  // the ceiling: the cheeks' planes (the glass's ends) across, the frame to the edge along out
  const cs = ends.map((q) => q.e[0] * fu[0] + q.e[1] * fu[1]), c0 = Math.min(...cs), c1 = Math.max(...cs);
  const out = SL.out, g = w.x * out[0] + w.z * out[1], q0 = g + MM(35) - MM(22), q1 = P * sg;   // (to the front face's plane: its boards cover the ceiling's ends)
  if (q1 - q0 < MM(150) || c1 - c0 < MM(300)) return;
  // the virtual upright face: along u (fu), up = across (y), its normal n_v = (−uz, ux) — the layers' side (sg 1, P 0); the world: u → u,
  // up → s·out, n_v → down, from the soffit
  const u = new THREE.Vector3(fu[0], 0, fu[1]), up = new THREE.Vector3(0, 1, 0), nv = new THREE.Vector3(-fu[1], 0, fu[0]), m = new THREE.Vector3(out[0], 0, out[1]), dn = new THREE.Vector3(0, -1, 0);
  const Bv = new THREE.Matrix4().makeBasis(u, up, nv);
  let s = 1, Bw = new THREE.Matrix4().makeBasis(u, m, dn);
  if (Bw.determinant() * Bv.determinant() < 0) { s = -1; Bw = new THREE.Matrix4().makeBasis(u, m.clone().negate(), dn); }
  const M = Bw.multiply(Bv.clone().transpose()); M.setPosition(0, SL.bot, 0);
  // (u·a + s·out·y: y = s·q; a — along fu the world's own)
  // (the boards to the front's plane, the coats on under the front's boards to its finish: + 108)
  const ya = s * q0, yb = s * q1, yc = s * (q1 + OFF.fin), Y = [Math.min(ya, yc), Math.max(ya, yc)];
  faces.push({ ux: fu[0], uz: fu[1], nx: -fu[1], nz: fu[0], sg: 1, P: 0, a0: c0, a1: c1, y0: Y[0], y1: Y[1], epsY: [Math.min(ya, yb), Math.max(ya, yb)], holes: [], hw: 0, wrap0: false, wrap1: false, ledge: false,
    ru: 1, ceil: `${SL.b.id}:${w.id}`, M, Mi: M.clone().invert(), solid: [[c0, Math.min(ya, yb), c1, Math.max(ya, yb)]], drip: s * (q1 + OFF.fin - MM(25)), base: Y[0] });
}
export function facadeFaces(objects) {
  const app = { objects }, units = masonry(app, false);
  if (!units.length && !objects.all('column').length) return [];
  let cx = 0, cz = 0; for (const b of units) { cx += b.x; cz += b.z; } cx /= units.length; cz /= units.length;
  const lines = wallLines(units), opens = findOpenings(app), faces = [], isOut = houseOutside(app);
  for (const L of lines) {
    if (L.units.length < 3) continue;
    const nx = -L.uz, nz = L.ux;
    // which side is out: away from the middle of the masonry
    let a0 = Infinity, a1 = -Infinity, lo = Infinity, hi = -Infinity;
    for (const u of L.units) { a0 = Math.min(a0, u.a0); a1 = Math.max(a1, u.a1); const c = u.b.x * nx + u.b.z * nz, h = across(u.b, nx, nz); lo = Math.min(lo, c - h); hi = Math.max(hi, c + h); }
    // which side is out: the side with less masonry near it (the house is on the inside: its
    // other walls; a loose block or a trial wall elsewhere on the plot does not turn it), the
    // middle of all the masonry only when that does not tell
    const am = (a0 + a1) / 2, md = (lo + hi) / 2, mine0 = new Set(L.units.map((u) => u.b));
    let wp = 0, wn = 0;
    for (const b of units) {
      if (mine0.has(b)) continue;
      const al = b.x * L.ux + b.z * L.uz, c = b.x * nx + b.z * nz - md;
      if (al < a0 - MM(300) || al > a1 + MM(300) || Math.abs(c) < MM(200) || Math.abs(c) > MM(12000)) continue;
      const wgt = (b.hl + b.hw) / (1 + Math.abs(c) / MM(3000));
      if (c > 0) wp += wgt; else wn += wgt;
    }
    let sg = Math.abs(wp - wn) > 0.15 * (wp + wn) && wp + wn > 0 ? (wp < wn ? 1 : -1) : (L.ux * am + nx * md - cx) * nx + (L.uz * am + nz * md - cz) * nz >= 0 ? 1 : -1;
    // the outline of the house decides first: the side the plot's edge reaches round the walls
    // (points along the line, a little off each face)
    if (isOut) {
      let vp = 0, vn = 0;
      for (const f of [0.2, 0.35, 0.5, 0.65, 0.8]) {
        const a = a0 + (a1 - a0) * f;
        for (const [sgn, c] of [[1, hi + MM(250)], [-1, lo - MM(250)]]) { const o = isOut(L.ux * a + nx * c, L.uz * a + nz * c); if (o === true) { if (sgn > 0) vp++; else vn++; } }
      }
      if (vp !== vn) sg = vp > vn ? 1 : -1;
    }
    // its tiers by their outer faces: a plinth standing out of the wall over it (or a wall
    // set back) is a face of its own — the wall's facade starts over the plinth
    const outer = (u) => { const c = u.b.x * nx + u.b.z * nz, h = across(u.b, nx, nz); return sg > 0 ? c + h : -(c - h); };
    // (one material within 60 mm is one wall: courses laid a little in or out by hand — the glue
    // under the boards makes it up, they go on flat over the outermost; another material — a brick
    // plinth under the blocks, even flush with them — or a step over 60 mm is a tier of its own:
    // the boards of each start and stop at its edges, not one sheet over brick and block)
    const mat = (u) => (u.b.kind === 'brick' ? 'brick' : u.b.kind === 'cinder' ? 'cinder' : 'block');
    const sorted = [...L.units].sort((p, q) => outer(p) - outer(q)), tiers = [];
    for (const u of sorted) {
      const f = outer(u), m = mat(u), T = tiers.find((q) => q.m === m && f - q.f0 < MM(60));
      if (T) { T.us.push(u); T.f = Math.max(T.f, f); } else tiers.push({ f, f0: f, m, us: [u] });
    }
    // (a tier in pieces that do not touch — a brick pier on the line of the wall, the brick plinth
    // under the blocks — is a face each: not one rectangle over both and the blocks between)
    const parts = [];
    for (const T of tiers) {
      const us = [...T.us].sort((p, q) => p.a0 - q.a0), par = us.map((_, i) => i), root = (i) => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; }, gap = MM(40);
      for (let i = 0; i < us.length; i++) for (let j = i + 1; j < us.length && us[j].a0 <= us[i].a1 + gap; j++) {
        if (Math.min(us[i].top, us[j].top) - Math.max(us[i].bot, us[j].bot) > -gap) par[root(i)] = root(j);
      }
      const g = new Map(); us.forEach((u, i) => { const r = root(i); (g.get(r) || g.set(r, []).get(r)).push(u); });
      for (const q of g.values()) parts.push({ ...T, us: q });
    }
    const big = parts.filter((T) => T.us.length >= 3);
    for (const T of big) {
      const mine = new Set(T.us.map((u) => u.b));
      let b0 = Infinity, b1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      // (from under the bed joint of the first course: the boards stand on the slab — an 11 mm slot was left open along the foot)
      for (const u of T.us) { b0 = Math.min(b0, u.a0); b1 = Math.max(b1, u.a1); y0 = Math.min(y0, u.bot - (u.b.u?.bedT || 0)); y1 = Math.max(y1, u.top); }
      const P = sg > 0 ? T.f : -T.f;
      if (b1 - b0 < MM(400)) continue;   // (a column of bricks across a wall: no face)
      // the outside only: no masonry against it in front (another leaf, a wall built on to it)
      // over a good part of it — a loose block lying on the plot does not count
      const front = units.filter((b) => {
        if (mine.has(b)) return false;
        const c = b.x * nx + b.z * nz, h = across(b, nx, nz), a = b.x * L.ux + b.z * L.uz, ha = across(b, L.ux, L.uz);
        const near = sg > 0 ? c - h > P - MM(30) && c - h < P + MM(150) : c + h < P + MM(30) && c + h > P - MM(150);
        return near && a + ha > b0 + MM(50) && a - ha < b1 - MM(50) && Math.min(b.top, y1) - Math.max(b.bot, y0) > Math.min(MM(100), (b.top - b.bot) * 0.6);
      });
      // (by the area it hides — a wall going across one end of it, 300 of its 4300 wide, hid nothing but took the face away: the wall in the
      // corner of an L-shaped house had no windows for the facade, no reveals, no sills — 426)
      const cover = front.reduce((sum, b) => { const a = b.x * L.ux + b.z * L.uz, ha = across(b, L.ux, L.uz); return sum + (Math.min(b.top, y1) - Math.max(b.bot, y0)) * (Math.min(a + ha, b1) - Math.max(a - ha, b0)); }, 0);
      if (front.length >= 3 && cover > (y1 - y0) * (b1 - b0) * 0.5) continue;
      // a tier standing out under it: the wall's facade starts on a starter track over it
      const ledge = big.some((o) => o !== T && o.f > T.f + MM(10) && Math.max(...o.us.map((u) => u.top)) <= y0 + MM(30));
      // (the openings in this face: masonry each side of them in it — a gap between the end of the
      // wall and a pier on its line is not a window of this face; [4]: a real opening, framed)
      const holes = opens.filter((o) => Math.abs(o.line.d - L.d) < 1e-9 && Math.abs(o.line.ux - L.ux) < 1e-9).map((o) => { const m = o.x * L.ux + o.z * L.uz, w = MM(o.w) / 2; return [m - w, o.y0, m + w, o.y1]; })
        .filter((h) => h[2] > b0 + MM(20) && h[0] < b1 - MM(20) && Math.min(h[3], y1) - Math.max(h[1], y0) > MM(20))
        .map((h) => [...h, h[0] > b0 + MM(40) && h[2] < b1 - MM(40) ? 1 : 0]);
      faces.push({ ux: L.ux, uz: L.uz, nx, nz, sg, P, a0: b0, a1: b1, y0, y1, holes, hw: L.hw, wrap0: false, wrap1: false, ledge, ru: Math.sign(L.ux * sg * nz - L.uz * sg * nx) || 1 });
    }
  }
  // the cheeks of a recess (365): the walls either side of glazing set back under a slab — their faces toward the glass are
  // outside from the frame's outer face (the glass line + 35) out to the cheek's front end; insulated and finished as the facade
  // (the realist: the coats lap onto the frame), up to the soffit's cladding (the slab's edge fascia: 134 under the concrete)
  for (const r of objects.all('window')) {
    if (!r.recess) continue;
    const legs = r.corner ? [[r.corner.dA, -1, r.corner.wA, r.corner.dB], [r.corner.dB, -1, r.corner.wB, r.corner.dA]].map(([d, , wl, o]) => {
      // a leg of corner glazing: from the corner along d to its support; its glass 105 in from O across (toward o); out = −o
      const Q = MM(105), O = r.corner.O, L = MM(wl);
      return { e: [O[0] + d[0] * L + o[0] * Q, O[1] + d[1] * L + o[1] * Q], toWin: [-d[0], -d[1]], out: [-o[0], -o[1]] };
    }) : (() => { const ux = Math.cos(r.yaw), uz = -Math.sin(r.yaw), out = [Math.sin(r.yaw), Math.cos(r.yaw)], hw = MM(r.w) / 2;
      return [1, -1].map((sd) => ({ e: [r.x + ux * hw * sd, r.z + uz * hw * sd], toWin: [-ux * sd, -uz * sd], out })); })();
    const SL = recessSlab(objects, r), ends = [];
    for (const { e, toWin, out } of legs) {
      // the cheek: the units against the glass's end, beyond it (away from the window), reaching out past the glass line
      const eu = e[0] * -toWin[0] + e[1] * -toWin[1], eo = e[0] * out[0] + e[1] * out[1];
      let front = -Infinity, top = -Infinity, topLow = -Infinity, hw = 0, foot = Infinity;
      for (const b of units) {
        const bu = b.x * -toWin[0] + b.z * -toWin[1], xu = across(b, -toWin[0], -toWin[1]), bo = b.x * out[0] + b.z * out[1], xo = across(b, out[0], out[1]);
        if (Math.abs(bu - xu - eu) > MM(25) || bo + xo < eo + MM(50)) continue;
        top = Math.max(top, b.top);   // (the cheek's masonry up to its top — not only its lowest courses: the ends stopped 143 under it, the realist 380)
        if (b.bot > r.y + MM(400)) continue;
        front = Math.max(front, bo + xo); topLow = Math.max(topLow, b.top); hw = Math.max(hw, xu); foot = Math.min(foot, b.bot - (b.u?.bedT || 0));
      }
      if (!Number.isFinite(front) || front - eo < MM(200)) continue;
      let colU = null;
      // a column the cheek runs into at its front (a frame's corner): the cheek goes on over its face to its front (its face up
      // to 100 proud of the wall's — inside the insulation)
      for (const c of objects.all('column')) {
        const a = MM(secOf(c).a) / 2, cu = c.x * -toWin[0] + c.z * -toWin[1], co = c.x * out[0] + c.z * out[1];
        if (!(fillOf(c) > 0.5) || cu - a > eu + 2 * hw || cu + a < eu || co - a - front > MM(150) || co + a < front) continue;
        if (c.y0 > top - MM(100) || colTop(c) < r.y + MM(300)) continue;   // (beside the cheek, not a pile under the floor: the end's insulation stood 150 mm out in the air in front of the masonry — the realist)   // (the wall laid up to it, or a joint short of it — the coats bridge that)
        if (co + a > front) { front = co + a; colU = [cu - a, cu + a]; }
      }
      // the cheek's end face, out across the wall's end (to its outer face): finished too, the cheek's coats round its corner
      { let fu = [-toWin[0], -toWin[1]]; if (fu[0] < -1e-6 || (Math.abs(fu[0]) < 1e-6 && fu[1] < 0)) fu = [-fu[0], -fu[1]];
        const nx = -fu[1], nz = fu[0], sg = out[0] * nx + out[1] * nz > 0 ? 1 : -1, ep = [e[0] + out[0] * (front - eo), e[1] + out[1] * (front - eo)];
        // (across the wall's end — or across the column's front, its whole width)
        const u0 = colU ? colU[0] : eu, u1 = colU ? colU[1] : eu + 2 * hw, sgU = -toWin[0] * fu[0] - toWin[1] * fu[1];
        const P = ep[0] * nx + ep[1] * nz, a0 = u0 * sgU, a1 = u1 * sgU;
        // (from the foot of the wall's masonry, as the walls' faces round it — not from the frame's sill 25 over the floor: a 24 mm strip of
        // the corner was left bare)
        faces.push(ends[ends.push({ ux: fu[0], uz: fu[1], nx, nz, sg, P, a0: Math.min(a0, a1), a1: Math.max(a0, a1), y0: Number.isFinite(foot) ? Math.min(foot, r.y + MM(25)) : r.y + MM(25), y1: SL && !SL.kant ? SL.bot - OFF.fin : SL?.kant ? SL.bot - MM(142) : Math.max(topLow, r.y + MM(r.h) - MM(142)), noUp: !!SL, holes: [], hw, wrap0: false, wrap1: false, ledge: false, ru: Math.sign(fu[0] * sg * nz - fu[1] * sg * nx) || 1, cheek: 'end', e }) - 1]); }
      // (its front end a corner with the end face — found below with the house's corners: the boards round it in turn)
      // the face's own frame: along it u (canonical: ux ≥ 0), n = (−uz, ux), sg — toward the window
      let fu = [out[0], out[1]]; if (fu[0] < -1e-6 || (Math.abs(fu[0]) < 1e-6 && fu[1] < 0)) fu = [-fu[0], -fu[1]];
      const nx = -fu[1], nz = fu[0], sg = toWin[0] * nx + toWin[1] * nz > 0 ? 1 : -1, P = e[0] * nx + e[1] * nz;
      const ga = (e[0] + out[0] * MM(35)) * fu[0] + (e[1] + out[1] * MM(35)) * fu[1], fa = (e[0] + out[0] * (front - eo)) * fu[0] + (e[1] + out[1] * (front - eo)) * fu[1];
      faces.push({ ux: fu[0], uz: fu[1], nx, nz, sg, P, a0: Math.min(ga, fa), a1: Math.max(ga, fa), y0: r.y + MM(25), y1: SL && !SL.kant ? SL.bot - OFF.fin : Math.max(topLow, r.y + MM(r.h) - MM(142)), holes: [], hw, wrap0: false, wrap1: false, ledge: false, ru: Math.sign(fu[0] * sg * nz - fu[1] * sg * nx) || 1, cheek: true, over: SL?.b.id });
    }
    if (SL && !SL.kant && ends.length) overRecess(faces, r, SL, ends, !units.some((u) => Math.abs(u.bot - SL.top) < MM(80) && beltContains(SL.b, u.x, u.z)));
  }
  // the corners: an end of a face meets an end of a face across it (a corner of the house —
  // not any wall the line of it crosses); the nearest such for each end, on the extents the
  // faces had before (the order they are met in does not matter)
  frameFaces(app, units, opens, faces);
  // (a slab's edge under the walls standing out of their face by up to the insulation's thickness: its boards in the walls' plane — one
  // plane down to the starter track, no shelf of insulation round the house for the water to stand on: the owner)
  for (const F of faces) {
    if (!F.frame || !F.ledge) continue;
    const W = faces.find((G) => !G.frame && !G.coatOnly && G.sg === F.sg && G.ux * F.ux + G.uz * F.uz > 0.999 && Math.abs(G.y0 - F.y1) < MM(60) && Math.min(G.a1, F.a1) - Math.max(G.a0, F.a0) > MM(300));
    const d = W ? (F.P - W.P) * F.sg : 0;
    // (the boards never in the concrete's face: an edge out by nearly the boards' thickness keeps 30 of them in front of it — a step of ≤ 30
    // at the starter track, not the concrete flickering through the boards' face, 379)
    if (W && d > MM(1) && d <= OFF.eps + MM(1)) { F.edge = F.P; F.P = W.P + F.sg * Math.max(0, d + MM(30) - OFF.eps); F.flush = d; F.under0 = (F.P - W.P) * F.sg; }
  }

  // the faces of their own (coatRegion.js: the planes of the masonry no face above takes — a pier, a wall's free end, a reveal, a niche, a
  // slab's edge, a wall's side toward the rooms): among the faces BEFORE the corners and the splash zone (the realist, 2026-12-15) — their
  // boards round the corners in turn with the walls', their rows on the walls' line, their XPS course with the walls'
  for (const F of coatFaces(app, faces)) faces.push(F);
  // (a slab's edge within 40 mm of the plane of the masonry over / under it: the boards' face in the walls' — one plane of the front, the
  // board 100 ± the step (≥ 50); its masonry where it is: F.P0, the coats on it at their depth by the region's .d — the realist, 2026-12-15)
  for (const F of faces) {
    if (!F.coatOnly || !F.conc) continue;
    let best = null;
    for (const G of faces) {
      if (G.coatOnly || G.ceil || G.M || G.sg * G.nx * F.nx + G.sg * G.nz * F.nz < 0.999) continue;
      const k = G.ux * F.ux + G.uz * F.uz, fa0 = k > 0 ? F.a0 : -F.a1, fa1 = k > 0 ? F.a1 : -F.a0;   // (F's extent in G's frame)
      if (Math.min(Math.abs(G.y0 - F.y1), Math.abs(G.y1 - F.y0)) > MM(80) || Math.min(G.a1, fa1) - Math.max(G.a0, fa0) < MM(300)) continue;
      const d = F.sg * F.P - G.sg * G.P;   // (the edge out of the wall's plane: + proud)
      if (Math.abs(d) <= MM(40) && d < OFF.eps - MM(50) + 1e-9 && (!best || Math.abs(d) < Math.abs(best.d))) best = { G, d };
    }
    if (best && Math.abs(best.d) > MM(0.5)) { F.P0 = F.P; F.P = F.sg * best.G.sg * best.G.P; F.flushTo = best.d; }
  }
  // (the realist, 2026-12-15) a reveal — a face of its own at the side of an opening with a window in it: a board 30 thick (its plane 70
  // into the masonry: the boards' back in it, their face 30 out; F.P0 the masonry's own), glued, no dowels, from the wall's plane to the
  // frame's outer face less 4 (F.revCut); the wall's boards run on over its end by 30 (the hole's edge on the boards' layer: h.rv0 / h.rv1).
  // A window set in later: the boards cut back to it when the faces are made again
  for (const w of objects.all('window')) {
    if (w.corner || w.recess) continue;
    const ux = Math.cos(w.yaw), uz = -Math.sin(w.yaw), out = [Math.sin(w.yaw), Math.cos(w.yaw)], hw = MM(w.w) / 2, half = MM(/slid|portal/i.test(w.key || '') ? 60 : 35);
    const Ms = faces.filter((M) => !M.coatOnly && !M.ceil && !M.M && M.sg * M.nx * out[0] + M.sg * M.nz * out[1] > 0.99 && Math.abs(M.sg * M.P - (w.x * out[0] + w.z * out[1])) < M.hw + MM(60));
    for (const sd of [-1, 1]) {
      const px = w.x + ux * hw * sd, pz = w.z + uz * hw * sd, M = Ms.find((q) => { const a = px * q.ux + pz * q.uz; return a > q.a0 - MM(60) && a < q.a1 + MM(60); }) || Ms[0];
      // (the wall's outer plane and its inner one, along out from the window's line)
      const dOut = M ? M.sg * M.P - (w.x * out[0] + w.z * out[1]) : MM(150), dIn = M ? 2 * M.hw - dOut : MM(150);
      for (const F of faces) {
        if (!F.coatOnly || F.conc || F.revCut || Math.abs(F.nx * ux + F.nz * uz) < 0.99 || Math.abs(px * F.nx + pz * F.nz - F.P) > MM(80)) continue;
        const ac = w.x * F.ux + w.z * F.uz, s = out[0] * F.ux + out[1] * F.uz > 0 ? 1 : -1, aOut = ac + s * dOut, aIn = ac - s * dIn, aFr = ac + s * (half + MM(4));
        if (Math.max(aOut, aIn) < F.a0 - MM(20) || Math.min(aOut, aIn) > F.a1 + MM(20) || Math.min(F.y1, w.y + MM(w.h)) - Math.max(F.y0, w.y) < MM(200)) continue;
        // (by the window's height: nothing from the frame in to the wall's inner plane, nothing past its outer plane — the wall's boards there)
        const y0 = w.y - MM(5), y1 = w.y + MM(w.h) + MM(5), far = MM(2000);
        F.revCut = [[Math.min(aFr, aIn - s * MM(30)), y0, Math.max(aFr, aIn - s * MM(30)), y1], s > 0 ? [aOut, y0, aOut + far, y1] : [aOut - far, y0, aOut, y1]];   // (on 30 past the inner plane: no sliver of a board left there)
        // (a reveal face no wider than the wall: its boards 30 thick — not over the frame's face; one going on past the wall (a room's wall in its
        // plane): its 100 kept, and none in the reveal itself)
        if (F.a1 - F.a0 <= 2 * (M?.hw ?? MM(150)) + MM(60)) { F.isRev = true; F.P0 = F.P; F.P = F.P - F.sg * (OFF.eps - MM(30)); }
        else F.revCut[0] = [Math.min(aOut, aIn - s * MM(1)), y0, Math.max(aOut, aIn - s * MM(1)), y1];
        if (M) for (const h of M.holes) { const as = px * M.ux + pz * M.uz; if (Math.abs(as - h[0]) < MM(60)) h.rv0 = true; if (Math.abs(as - h[2]) < MM(60)) h.rv1 = true; }
        F.revOf = M;
      }
    }
  }
  const orig = faces.map((F) => [F.a0, F.a1]);
  faces.forEach((F, fi) => {
    const best = [null, null], all = [[], []];
    if (F.ceil) return;
    faces.forEach((G, gi) => {
      if (F === G || G.ceil) return;
      const k = G.nx * F.ux + G.nz * F.uz;   // (G's across = ± F's along)
      if (Math.abs(k) < 0.99) return;
      // (a reveal's plane is its masonry's (P0), not its thin boards' base 70 in)
      const aG = (G.isRev ? G.P0 : G.P) * Math.sign(k), bF = (F.isRev ? F.P0 : F.P) * Math.sign(F.nx * G.ux + F.nz * G.uz), [g0, g1] = orig[gi], [f0, f1] = orig[fi];
      // (a face of its own: its planes are the masonry's own — a corner with it only where the two meet at the masonry's edge, ≤ 70 mm: not
      // a wall's end pulled 280 mm out to a pier or a reveal near it)
      const own = F.coatOnly || G.coatOnly, tol = (h) => (own ? MM(70) : 2 * h + MM(80));
      if (Math.min(Math.abs(bF - g0), Math.abs(bF - g1)) > tol(F.hw)) return;   // (F's plane at an end of G)
      const both = Math.min(G.y1, F.y1) - Math.max(G.y0, F.y0), part = both < (F.overOpen != null ? MM(50) : (F.y1 - F.y0) * 0.5);   // (the face over a recess: the walls go up over the slab's edge only later — the belt)
      if (both < MM(50)) return;
      const out = G.sg * k;   // (G faces along +u of F: F's far end)
      const e = out > 0 ? 1 : 0, d = Math.abs(aG - (e ? f1 : f0));
      // (a wall's neighbour is a wall, a slab's edge's — a slab's edge, when both end at the corner: the edges of two floors are one face, its box
      // over the storey between them — taken for the neighbour, it left the ends of the wall's boards bare of plaster on every other row — 426)
      const rank = d + (!!G.coatOnly !== !!F.coatOnly ? MM(5) : 0);
      if (d < tol(G.hw)) { all[e].push({ aG, G, bF }); if (!part && (!best[e] || rank < best[e].rank)) best[e] = { d, rank, aG, G, bF }; }
    });
    // (the others at the same corner — a wall two storeys high in one plane has a face of each floor round it: the ends of all their boards)
    const more = (e) => all[e].filter((q) => q.G !== best[e].G && Math.abs(q.aG - best[e].aG) < MM(5)).map((q) => ({ G: q.G, aF: q.bF }));
    const wrap = Math.abs(F.ux) >= Math.abs(F.uz);
    // (cn: the face round the corner, and where this one's plane is along it)
    // (a wall's end round to a recess's cheek whose plane is behind the end's own edge — a column at the front standing proud of the wall
    // into the recess: the end keeps its edge (the column's corner), its boards run on past it only to the cheek's insulation's face)
    const keep = (e) => F.cheek === 'end' && best[e].G.cheek === true && (e ? best[e].aG < orig[fi][1] - MM(5) : best[e].aG > orig[fi][0] + MM(5));
    if (best[1]) { const k = keep(1), d = k ? orig[fi][1] - best[1].aG : 0; F.a1 = k ? orig[fi][1] : best[1].aG; F.wrap1 = wrap; F.cn1 = { G: best[1].G, aF: best[1].bF, run: Math.max(0, OFF.eps - d), more: more(1) }; }
    if (best[0]) { const k = keep(0), d = k ? best[0].aG - orig[fi][0] : 0; F.a0 = k ? orig[fi][0] : best[0].aG; F.wrap0 = wrap; F.cn0 = { G: best[0].G, aF: best[0].bF, run: Math.max(0, OFF.eps - d), more: more(0) }; }
  });
  // the rows of the boards from one line for the faces that meet round corners (the lowest foot of them — the starter track): their
  // joints meet at the corners, the boards round them in turn by the row (the realist: 14 mm steps between a wall's rows and its end's)
  // (a face of its own with no corner — a pier beside a wall, a reveal, a niche's side: its rows and its XPS on the line of the face its
  // masonry touches (≤ 120 mm apart in plan, over half its height) — F.nb; the realist: «ряды в линию с соседом», «верх XPS как у соседа ±2»)
  for (const F of faces) {
    if (!F.coatOnly || F.cn0 || F.cn1) continue;
    const ends = (G) => [0, 1].map((e) => { const a = e ? G.a1 : G.a0; return [G.ux * a + G.nx * G.P, G.uz * a + G.nz * G.P]; });
    const seg = (p, [A, B]) => { const dx = B[0] - A[0], dz = B[1] - A[1], L = dx * dx + dz * dz, t = L ? Math.max(0, Math.min(1, ((p[0] - A[0]) * dx + (p[1] - A[1]) * dz) / L)) : 0; return Math.hypot(p[0] - A[0] - t * dx, p[1] - A[1] - t * dz); };
    let best = null;
    for (const G of faces) {
      if (G === F || G.coatOnly || G.ceil || G.M || Math.min(G.y1, F.y1) - Math.max(G.y0, F.y0) < (F.y1 - F.y0) * 0.5) continue;
      const eF = ends(F), eG = ends(G), d = Math.min(...eF.map((p) => seg(p, eG)), ...eG.map((p) => seg(p, eF)));
      if (d <= MM(120) && (!best || d < best.d)) best = { G, d };
    }
    if (best) F.nb = best.G;
  }
  { const par = faces.map((_, i) => i), root = (i) => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; }, ix = new Map(faces.map((F, i) => [F, i]));
    faces.forEach((F, i) => { for (const c of [F.cn0, F.cn1, F.nb && { G: F.nb }]) if (c && ix.has(c.G)) par[root(i)] = root(ix.get(c.G)); });
    const base = new Map(); faces.forEach((F, i) => { const r = root(i); base.set(r, Math.min(base.get(r) ?? Infinity, F.y0)); });
    faces.forEach((F, i) => { if (!F.ceil) F.base = base.get(root(i)); }); }
  // up the ring beam cast on the wall (its band over the top course) and the gables of the
  // roof (built with it, not of units): the face goes up to the gable's slopes — the part
  // over them a hole in 100 mm steps
  for (const F of faces) {
    for (const b of objects.all('belt')) {
      if (F.cheek === true || F.noUp || F.ceil || F.overOpen || !(b.fill > 0.3) || b.lform || Math.abs(b.top - F.y1) > MM(40)) continue;   // (a cheek stops under the recess's ceiling)
      // (a slab's edge, a ring beam's band on the masonry: a face of its own (coatRegion's planes) — its boards a strip of their own, the
      // owner 2026-12-15 «по торцам и перекрытиям, но отдельными листами»: the wall's face no longer goes on up over it — not two boards
      // one over the other there)
      if (b.kind !== 'pool' && b.kind !== 'upstand') continue;
      const am = (F.a0 + F.a1) / 2, c = F.P - F.sg * F.hw, [x, z] = [F.ux * am + F.nx * c, F.uz * am + F.nz * c];
      if (beltContains(b, x, z)) F.y1 = Math.max(F.y1, b.top + b.H);
    }
    for (const r of objects.all('proof')) {
      if (!r.done?.plate || F.y1 < r.y0 - MM(60)) continue;   // (the wall under the roof, not a plinth)
      for (const pts of gableWalls(r)) {
        const q = pts.map(([x, y, z]) => [x * F.ux + z * F.uz, y, x * F.nx + z * F.nz]);
        if (q.some(([, , c]) => Math.abs(c - F.P) > MM(80))) continue;
        q.sort((p, o) => p[0] - o[0]);
        const topAt = (a) => { for (let i = 1; i < q.length; i++) if (a <= q[i][0]) { const t = (a - q[i - 1][0]) / Math.max(1e-9, q[i][0] - q[i - 1][0]); return q[i - 1][1] + (q[i][1] - q[i - 1][1]) * Math.max(i === 1 ? -Infinity : 0, Math.min(1, t)); } const u = q.at(-1), v = q.at(-2); return u[1] + (v ? (u[1] - v[1]) * (a - u[0]) / Math.max(1e-9, u[0] - v[0]) : 0); };   // (past its ends: the slope goes on — the insulation's run-on round the corner is cut under the eaves too)
        const Y = Math.max(...q.map((p) => p[1]));
        if (Y <= F.y1) continue;
        F.y1 = Y;
        // the top follows the slopes (the boards, the coats, the panels cut along them)
        F.top = q.map(([a, y]) => [a, y]); F.topAt = topAt; F.gableP = q.reduce((v, p) => v + p[2], 0) / q.length;
        F.gable = true;
      }
    }
  }
  splashAndCaps(objects, faces);
  // (a slab's edge: the faces of the walls over / under it in its direction — its joints off theirs, edgeRow)
  for (const F of faces) {
    if (!F.coatOnly || !F.conc) continue;
    F.edgeNb = [];
    for (const G of faces) {
      if (G === F || G.coatOnly || G.ceil || G.M || G.sg * G.nx * F.sg * F.nx + G.sg * G.nz * F.sg * F.nz < 0.999 || Math.abs(G.sg * G.P - F.sg * F.P) > MM(150)) continue;
      const k = G.ux * F.ux + G.uz * F.uz, fa0 = k > 0 ? F.a0 : -F.a1, fa1 = k > 0 ? F.a1 : -F.a0;
      if (Math.min(G.a1, fa1) - Math.max(G.a0, fa0) < MM(100)) continue;
      if (Math.abs(G.y0 - F.y1) < MM(80)) F.edgeNb.push({ G, up: true }); else if (Math.abs(G.y1 - F.y0) < MM(80)) F.edgeNb.push({ G, up: false });
    }
  }
  for (const F of faces) F.key = F.coatOnly ? 'coat:' + Math.round(Math.atan2(F.uz, F.ux) * 1000) + ':' + Math.round((F.P0 ?? F.P) / CELL) + ':' + Math.round(F.y0 / CELL) : faceKey(F);
  return faces;
}
// (380, the realist) the splash zone: extruded polystyrene (XPS) from a face's foot up to the level in front of it (within 1 m: a terrace,
// the recess's floor, the ground, a blind area) + 300 — a recess's cheeks + 325 (the tray's grating); a slab's edge on piles — all of it.
// The free top of a slab's edge (nothing of the walls over its insulation): a drip flashing over it — F.flash [[a0, a1, corner0, corner1]]
function splashAndCaps(objects, faces) {
  const isOut = houseOutside({ objects });
  const slabs = objects.all('belt').filter((b) => b.fill > 0.3 && !b.lform && b.kind !== 'upstand');
  const boxes = unitBoxes({ objects }).filter((b) => b.u.kind !== 'prop'), belts = objects.all('belt').filter((b) => b.fill > 0.3);
  const solid = (x, y, z) => boxes.some((q) => y > q.bot - (q.u.bedT ?? 0) && y < q.top && Math.abs((x - q.x) * q.ux + (z - q.z) * q.uz) < q.hl && Math.abs(-(x - q.x) * q.uz + (z - q.z) * q.ux) < q.hw) || belts.some((b) => y >= b.top && y <= b.top + b.H && beltContains(b, x, z));
  const at = (F, a, c) => [F.ux * a + F.nx * c, F.uz * a + F.nz * c];
  // (a room's wall: masonry across the room in front of it — five rays out over the half-space in front at two heights, most of them on masonry
  // within 8 m: a room, its doors open or not)
  const _room = new Map(), walled = (F) => { if (_room.has(F)) return _room.get(F); let hits = 0, n = 0;
    for (const t of [-0.6, -0.3, 0, 0.3, 0.6]) for (const y of [F.y0 + (F.y1 - F.y0) * 0.3, F.y0 + (F.y1 - F.y0) * 0.7]) {
      n++; const am = (F.a0 + F.a1) / 2, c0 = F.P + F.sg * MM(300);
      for (let d = 0; d < MM(8000); d += MM(150)) { const a = am + t * d, c = c0 + F.sg * d; const [x, z] = at(F, a, c); if (solid(x, y, z)) { hits++; break; } }
    }
    _room.set(F, hits >= n / 2); return hits >= n / 2; };
  const level = (x, z, below) => { let h = GROUND.at ? GROUND.at(x, z) ?? -Infinity : -Infinity; for (const b of slabs) { const t = b.top + b.H; if (t <= below && t > h && beltContains(b, x, z)) h = t; } return h; };
  for (const F of faces) {
    if (F.ceil || F.overOpen) continue;
    if (F.ledge) { F.xps = F.y1; continue; }
    // (a wall that goes on into the house: what splashes it is out of doors — not the floor of the room on its other half, 426)
    let fl = -Infinity, fo = -Infinity, any = false;
    for (const f of [0.15, 0.5, 0.85]) for (const d of [MM(300), MM(600), MM(1000)]) {
      const a = F.a0 + (F.a1 - F.a0) * f, c = F.P + F.sg * d, x = F.ux * a + F.nx * c, z = F.uz * a + F.nz * c, h = level(x, z, F.y0 + MM(150));
      fl = Math.max(fl, h); if (isOut && isOut(x, z) === true) { any = true; fo = Math.max(fo, h); }
    }
    if (any) fl = fo;
    // (a wall's side toward a room: nothing splashes it — plain EPS to the floor, 435: a green foot stood round the rooms. Inside the house; or, the
    // house open somewhere, a slab under and a slab over in front and walls round it — not a terrace in the nook of two walls)
    if (F.coatOnly && !F.isRev && !F.conc && F.a1 - F.a0 > MM(600)) {
      const p = at(F, (F.a0 + F.a1) / 2, F.P + F.sg * MM(600)), floor = slabs.some((b) => Math.abs(b.top + b.H - F.y0) < MM(150) && beltContains(b, p[0], p[1]));
      if ((isOut && !any && isOut(p[0], p[1]) === false) || (floor && slabs.some((b) => b.top > F.y0 + MM(1800) && b.top < F.y0 + MM(4500) && beltContains(b, p[0], p[1])) && walled(F))) { F.room = true; continue; }
    }
    const top = fl + (F.cheek ? MM(325) : MM(300));
    if (Number.isFinite(top) && top > F.y0 + MM(50)) F.xps = Math.min(F.y1, top);
  }
  // (a wall's face right over a slab's edge in nearly its plane: its XPS's joints off that edge's — F.under)
  for (const F of faces) { if (F.ledge || F.ceil) continue; const G = faces.find((q) => q.ledge && q.sg === F.sg && q.ux * F.ux + q.uz * F.uz > 0.999 && Math.abs(q.y1 - F.y0) < MM(60) && Math.abs(q.P - F.P) < MM(60) && Math.min(q.a1, F.a1) - Math.max(q.a0, F.a0) > MM(300)); if (G) F.under = G; }
  // (one line round a corner: the faces that meet round corners take the highest zone among them — the XPS course goes round the corner,
  // the rows above it one line and the boards round it in turn (379); a slab's edge on piles keeps its own)
  { const par = faces.map((_, i) => i), root = (i) => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; }, ix = new Map(faces.map((F, i) => [F, i]));
    faces.forEach((F, i) => { for (const c of [F.cn0, F.cn1, F.nb && { G: F.nb }]) if (c && ix.has(c.G) && !F.ledge && !c.G.ledge && !F.room && !c.G.room) par[root(i)] = root(ix.get(c.G)); });
    // (of those that start at one level: a balcony's zone on the first floor is not the ground floor's — through the corners it went down the
    // whole of it, a house green to the slab, 426)
    const top = new Map(); faces.forEach((F, i) => { if (F.xps != null && !F.ledge) (top.get(root(i)) || top.set(root(i), []).get(root(i))).push([F.y0, F.xps]); });
    faces.forEach((F, i) => { const t = (top.get(root(i)) || []).reduce((m, [y, v]) => (Math.abs(y - F.y0) < MM(600) ? Math.max(m, v) : m), -Infinity); if (!F.ledge && !F.ceil && !F.room && F.overOpen == null && t > F.y0 + MM(50)) F.xps = Math.min(F.y1, t); }); }
  for (const F of faces) {
    if (!F.ledge) continue;
    let free = [[F.a0 - (F.cn0 ? OFF.fin : 0), F.a1 + (F.cn1 ? OFF.fin : 0)]];
    for (const G of faces) {
      if (G === F || G.ledge || G.ceil || G.ux * F.ux + G.uz * F.uz < 0.999 || G.sg !== F.sg || Math.abs(G.y0 - F.y1) > MM(60) || Math.abs(G.P - F.P) > MM(60)) continue;
      const b0 = G.a0 - MM(5) - (G.cn0 ? OFF.fin : 0), b1 = G.a1 + MM(5) + (G.cn1 ? OFF.fin : 0);
      free = free.flatMap(([p, q]) => [[p, Math.min(q, b0)], [Math.max(p, b1), q]]).filter(([p, q]) => q - p > MM(50));
    }
    const mitre = ([p, q]) => [p, q, !!F.cn0 && p <= F.a0 - OFF.fin + MM(1), !!F.cn1 && q >= F.a1 + OFF.fin - MM(1)];
    F.flash = free.map(mitre);
    // (under a wall whose boards stand back from the edge's: a level shelf for water and ice — a strip falling outward over it, the realist 434)
    const step = F.under0 != null ? F.under0 : 0;
    if (step > MM(10)) F.shelf = free.reduce((q, [a, b]) => q.flatMap(([c, d]) => [[c, Math.min(d, a)], [Math.max(c, b), d]]).filter(([c, d]) => d - c > MM(50)), [[F.a0 - (F.cn0 ? OFF.fin : 0), F.a1 + (F.cn1 ? OFF.fin : 0)]]).map(mitre);
  }
  // (the realist, 2026-12-15) the free top of a face of its own outside — a pier's, a wall end's, a slab's edge with nothing over it: no
  // masonry, slab or beam on it (just behind its face, 40 over), no face of the walls going on up in its plane — a drip flashing over it too;
  // its boards stop flush with the masonry's top (the rows to F.y1). Mitred where the face round the corner has one as well
  for (const F of faces) {
    if ((!F.coatOnly && F.overOpen == null) || F.flash || F.topAt || !isOut || F.a1 - F.a0 < MM(50)) continue;   // (a gable — topAt — has the roof over it: its flashing stood out through the sheets by the ridge)
    const mid = at(F, (F.a0 + F.a1) / 2, F.P + F.sg * MM(300)), ym = (F.y0 + F.y1) / 2;
    if (isOut(mid[0], mid[1]) !== true) continue;
    if (walled(F)) continue;   // (a room's wall — not outside, no flashing)
    const back = F.P - F.sg * MM(30), y = F.y1 + MM(40);
    if ([0.1, 0.5, 0.9].some((f) => { const [x, z] = at(F, F.a0 + (F.a1 - F.a0) * f, back); return solid(x, y, z); })) continue;
    let free = [[F.a0 - (F.cn0 ? OFF.fin : 0), F.a1 + (F.cn1 ? OFF.fin : 0)]];
    for (const G of faces) {
      if (G === F || G.ceil || G.M || G.sg * G.nx * F.sg * F.nx + G.sg * G.nz * F.sg * F.nz < 0.999 || Math.abs(G.y0 - F.y1) > MM(60) || Math.abs(G.sg * G.P - F.sg * F.P) > MM(60)) continue;
      const k = G.ux * F.ux + G.uz * F.uz, g0 = k > 0 ? G.a0 : -G.a1, g1 = k > 0 ? G.a1 : -G.a0, b0 = g0 - MM(5) - OFF.fin, b1 = g1 + MM(5) + OFF.fin;
      free = free.flatMap(([p, q]) => [[p, Math.min(q, b0)], [Math.max(p, b1), q]]).filter(([p, q]) => q - p > MM(50));
    }
    if (free.length) F.flash = free.map(([p, q]) => [p, q, false, false]);
  }
  for (const F of faces) if ((F.coatOnly || F.overOpen != null) && F.flash) F.flash = F.flash.map(([p, q]) => [p, q, !!F.cn0?.G.flash && p <= F.a0 - OFF.fin + MM(1), !!F.cn1?.G.flash && q >= F.a1 + OFF.fin - MM(1)]);
}
const faceKey = (F) => `${Math.round(Math.atan2(F.uz, F.ux) * 1000)}:${F.sg}:${Math.round(F.P / CELL)}:${Math.round(F.y0 / CELL)}${F.ceil ? ':c' + F.ceil : ''}`;
// the record of a face (by its plane: the walls may be re-laid)
// (a slab's edge brought to the walls' plane (F.P0 its own): a record of it from before matches too)
export const recOf = (recs, F) => recs.find((r) => (r.ceil ?? null) === (F.ceil ?? null) && r.ux * F.ux + r.uz * F.uz > 0.999 && r.sg === F.sg && (Math.abs(r.P - F.P) < MM(20) || (F.P0 != null && Math.abs(r.P - F.P0) < MM(20))) && (r.y0 == null || Math.abs(r.y0 - F.y0) < MM(150)));
export const bareFace = (F) => (F.bareOf === F ? F : Object.assign(Object.create(Object.getPrototypeOf(F)), F, { P: F.P - F.sg * OFF.eps, bareOf: F }));
export const W = (F, a, y, off) => { const c = F.P + F.sg * off, p = [F.ux * a + F.nx * c, y, F.uz * a + F.nz * c]; return F.M ? _wv.set(...p).applyMatrix4(F.M).toArray() : p; };
const _wv = new THREE.Vector3();
// the face's outward normal in the world (a recess's ceiling: down)
export const nOf = (F) => { const n = new THREE.Vector3(F.sg * F.nx, 0, F.sg * F.nz); return F.M ? n.transformDirection(F.M) : n; };
// the face's extent at an offset (round the corner it wraps)
// (the face that stops at a corner: its coats run on over the end of the other's insulation)
// (a ventilated facade: the panels of the face that stops run on to the back of the other's panels —
// the angle covers the joint; no gap down the corner)
const endOff = (F, e, off) => ((e ? F.wrap1 : F.wrap0) ? off : !(e ? F.cn1 : F.cn0) ? 0 : off > OFF.eps + 1e-9 && off < OFF.pan - 1e-9 ? OFF.eps : off >= OFF.vent0 - 1e-9 ? OFF.vent0 - MM(1) : 0);
export const ext = (F, off) => [F.a0 - endOff(F, 0, off), F.y0, F.a1 + endOff(F, 1, off), F.y1];

// ---- rects and cells ----------------------------------------------------------------------------
export const inR = (r, a, y) => a >= r[0] && a <= r[2] && y >= r[1] && y <= r[3];
export function minus(rects, h) {
  const out = [];
  for (const r of rects) {
    if (h[0] >= r[2] || h[2] <= r[0] || h[1] >= r[3] || h[3] <= r[1]) { out.push(r); continue; }
    if (h[1] > r[1]) out.push([r[0], r[1], r[2], h[1]]);
    if (h[3] < r[3]) out.push([r[0], h[3], r[2], r[3]]);
    const y0 = Math.max(r[1], h[1]), y1 = Math.min(r[3], h[3]);
    if (h[0] > r[0]) out.push([r[0], y0, h[0], y1]);
    if (h[2] < r[2]) out.push([h[2], y0, r[2], y1]);
  }
  return out;
}
const clip = (r, e) => { const q = [Math.max(r[0], e[0]), Math.max(r[1], e[1]), Math.min(r[2], e[2]), Math.min(r[3], e[3])]; return q[2] - q[0] > 1e-7 && q[3] - q[1] > 1e-7 ? q : null; };
// a piece as it is on the wall: its rect cut to the face and round the openings
export function cutPiece(F, r, off) {
  // (a board cut at a corner when it went on: its ends along the face, r[4]…r[5])
  // (the board itself may run on round either end of a corner by its thickness, as epsTrim cut it)
  const own = typeof r[4] === 'number';
  // (a board notched at a corner: its other ends above / below the line r[6])
  if (own && typeof r[6] === 'number' && r[6] > r[1] && r[6] < r[3]) {
    const g = r[6], up = r[9] ? [r[7], g, r[8], r[3]] : [r[4], g, r[5], r[3]], dn = r[9] ? [r[4], r[1], r[5], g] : [r[7], r[1], r[8], g];
    return [...cutPiece(F, [dn[0], dn[1], dn[2], dn[3], dn[0], dn[2]], off), ...cutPiece(F, [up[0], up[1], up[2], up[3], up[0], up[2]], off)];
  }
  const r0own = own ? r : null;
  if (own) r = [Math.max(r[0], r[4]), r[1], Math.min(r[2], r[5]), r[3]];
  const q = clip(r, own && Math.abs(off - OFF.eps) < 1e-9 ? [F.a0 - (F.cn0 || F.coatOnly ? OFF.eps : 0), F.epsY?.[0] ?? F.y0, F.a1 + (F.cn1 || F.coatOnly ? OFF.eps : 0), F.epsY?.[1] ?? F.y1] : ext(F, off)); if (!q) return [];
  // (a hole that reaches the face's end — glass or air at an open corner — takes the run-on past that end too: no board over nothing, 379)
  const run = own && Math.abs(off - OFF.eps) < 1e-9, e0 = F.a0 + MM(1), e1 = F.a1 - MM(1);
  let out = [q]; for (let h of F.holes) {
    // (a reveal with its board beside it: the wall's board on over that board's end by its 30 — the realist, 2026-12-15)
    if (run && (h.rv0 || h.rv1)) h = [h[0] + (h.rv0 ? MM(30) : 0), h[1], h[2] - (h.rv1 ? MM(30) : 0), h[3], ...h.slice(4)];
    out = minus(out, run && (h[0] <= e0 || h[2] >= e1) ? [h[0] <= e0 ? Math.min(h[0], F.a0 - OFF.eps - MM(1)) : h[0], h[1], h[2] >= e1 ? Math.max(h[2], F.a1 + OFF.eps + MM(1)) : h[2], h[3], ...h.slice(4)] : h);
  }
  // (a reveal: from the wall's plane to the frame, 4 mm short of it — no run-on round its ends)
  if (F.revCut) for (const h of F.revCut) out = minus(out, h);
  // (a face of its own: no sliver of a board under 20 mm wide — cut to its masonry, what is left of a board that narrow is not laid; the
  // heights not: a board cut by the courses' bands goes on whole in them)
  if (F.coatOnly && run) out = out.filter((p) => p[2] - p[0] >= MM(20) - 1e-9);
  // (a face of its own — a pier, a wall's end, a reveal, a niche, a slab's edge (the owner 2026-12-15: «и по торцам и перекрытиям, но
  // отдельными листами»): its boards on its masonry only — its region, no board over an opening or the air beside it; at an end of the
  // masonry (a corner) run on by their own thickness: over the edges of the next walls' boards)
  // (a wall's face too — its rectangle is the box round its masonry: a wall stepping down at its end (the house's wall over the annex, 3529
  // there, 4541 by it) had its boards up in the air over the low part, the run-on round the corner in turn into nothing — 2026-12-16; the
  // gable over the masonry (no units) kept: a band from the masonry's top up; over a ring beam it is the beam's band that goes up it — 426:
  // cut to the band, the gable of a house with a ring beam took no boards at all)
  const plain = !F.coatOnly && !F.frame && !F.cheek && F.overOpen == null && !F.ceil && !F.M && F.region?.length;
  if ((F.coatOnly || plain) && F.region?.length) {
    // (a wall's masonry ending within 300 of its face's end: on to the end — the corner's plane — and its run-on)
    const R = tallRegion(F.region).map((g) => plain ? [g[0] - F.a0 < MM(300) ? F.a0 - off : g[0] - (g.e0 ? off : 0), g[1] - MM(1), F.a1 - g[2] < MM(300) ? F.a1 + off : g[2] + (g.e1 ? off : 0), g[3] + MM(1)] : [g[0] - (g.e0 ? off : 0), g[1], g[2] + (g.e1 ? off : 0), g[3]]);
    if (F.topAt) { const top = Math.max(...F.region.map((g) => g[3])); R.push([F.a0 - off, top - MM(1), F.a1 + off, Infinity]); }
    out = out.flatMap((p) => R.map((g) => clip(p, g)).filter(Boolean));
  }
  // (the corner's foot under the other face's start: a cheek starts 25 over the floor, its end at the masonry's foot — in the row where the
  // cheek runs on round the corner, the end's board takes the strip under it, 380)
  if (run) for (const e of [0, 1]) {
    const cn = e ? F.cn1 : F.cn0, end = e ? F.a1 : F.a0, R = r0own;
    if (!cn || !(cn.G.y0 > F.y0 + MM(1)) || !R) continue;
    const touches = Math.abs((e ? R[5] : R[4]) - end) < MM(1);   // (a board that stops at the end: no run-on in its row)
    const y0 = Math.max(F.y0, R[1]), y1 = Math.min(cn.G.y0, R[3]), w = cn.run ?? OFF.eps;
    if (touches && y1 > y0 + 1e-7) out.push(e ? [end, y0, end + w, y1] : [end - w, y0, end, y1]);
  }
  // a gable: what is over its slopes is off (the rest is cut along them when it is drawn)
  if (F.topAt) out = out.filter((p) => Math.max(F.topAt(p[0]), F.topAt(p[2]), ...F.top.filter(([a]) => a > p[0] && a < p[2]).map(([, y]) => y)) > p[1] + MM(5));
  return out;
}
// a rect under the top of the face: pieces [a0, a1, y0, top at a0, top at a1] (split where the
// top line bends; a flat top: the rect as it is)
function slant(F, r) {
  if (!F.topAt) return [[r[0], r[2], r[1], r[3], r[3]]];
  const xs = [r[0], ...F.top.map(([a]) => a).filter((a) => a > r[0] && a < r[2]), r[2]], out = [];
  for (let i = 0; i + 1 < xs.length; i++) {
    const a0 = xs[i], a1 = xs[i + 1], t0 = Math.min(r[3], F.topAt(a0)), t1 = Math.min(r[3], F.topAt(a1));
    if (t0 <= r[1] + 1e-7 && t1 <= r[1] + 1e-7) continue;
    if (t0 <= r[1] || t1 <= r[1]) {   // (the line crosses the bottom: up to where it does)
      const f = (r[1] - t0) / (t1 - t0), ac = a0 + (a1 - a0) * f;
      if (t0 > r[1]) out.push([a0, ac, r[1], t0, r[1]]); else out.push([ac, a1, r[1], r[1], t1]);
    } else out.push([a0, a1, r[1], t0, t1]);
  }
  return out;
}
export const area = (rs) => rs.reduce((s, r) => s + (r[2] - r[0]) * (r[3] - r[1]), 0);
// the cells: a Set of keys; stored as runs [j, i0, i1] (i1 past the end)
export const ck = (i, j) => (j + 30000) * 60000 + (i + 30000);
export const cij = (k) => [(k % 60000) - 30000, Math.floor(k / 60000) - 30000];
const _dec = new WeakMap();
export function cellsOf(runs) {
  if (!runs?.length) return new Set();
  let s = _dec.get(runs); if (s) return s;
  s = new Set(); for (const [j, i0, i1] of runs) for (let i = i0; i < i1; i++) s.add(ck(i, j));
  _dec.set(runs, s); return s;
}
export function runsOf(set) {
  const rows = new Map();
  for (const k of set) { const [i, j] = cij(k); (rows.get(j) || rows.set(j, []).get(j)).push(i); }
  const out = [];
  for (const [j, is] of [...rows].sort((p, q) => p[0] - q[0])) { is.sort((p, q) => p - q); let s0 = is[0], prev = is[0]; for (const i of is.slice(1)) { if (i !== prev + 1) { out.push([j, s0, prev + 1]); s0 = i; } prev = i; } out.push([j, s0, prev + 1]); }
  return out;
}
// cells → rects (row runs, merged up while the same)
function cellRects(set) {
  const runs = runsOf(set), open = new Map(), out = [];
  let row = null;
  for (const [j, i0, i1] of runs) {
    if (j !== row) { for (const [k, r] of [...open]) if (r.j1 < j) { out.push(r); open.delete(k); } row = j; }
    const k = i0 + ':' + i1, r = open.get(k);
    if (r && r.j1 === j) r.j1 = j + 1; else { if (r) out.push(r); open.set(k, { i0, i1, j0: j, j1: j + 1 }); }
  }
  out.push(...open.values());
  return out.map((r) => [r.i0 * CELL, r.j0 * CELL, r.i1 * CELL, r.j1 * CELL]);
}
// the slots of the boards / the panels: from the corner and the bottom of the face, the
// insulation staggered by half a board
// THE BOARDS OF INSULATION ON A FACE, row by row, as they go up on site (the realist, 2026-12-04, the owner: «как ложится утеплитель на
// углы, почему так? там потом дыры»): the rows from the face's base line (common to the faces round its corners); at a corner the boards
// run on over it by their thickness every other row — one wall's in this row, the other's in the next («в зуб», by the row, not by which
// went up first: a straight joint up the corner or a hole there were left); a row starts at its left end (as seen from outside) with a
// whole board, half a board every other row (the joints staggered); no piece under 200 mm — the last board and the piece left after it
// cut in two equal, so the last row and the one under it
const MINP = MM(200);
const runOn = (F, e, k) => !!(e ? F.cn1 : F.cn0) && ((((k + (Math.abs(F.ux) >= Math.abs(F.uz) ? 0 : 1)) % 2) + 2) % 2 === 0);
function pieces(lo, hi, first, B, avoid = []) {
  if (hi - lo <= B + 1e-9) return [[lo, hi]];
  const out = []; let x = lo, w = first;
  while (x < hi - 1e-9) { const x1 = Math.min(hi, x + w); out.push([x, x1]); x = x1; w = B; }
  // (the end: the last joint where it is if its piece is ≥ 200 and it is ≥ 200 off the rows' next to it; else the last two pieces cut
  // anew — each ≥ 200 and ≤ a board — the joint as far as it can be off theirs, up to half a board (the realist, 379: two rows' end
  // cuts each on its own put the joints 5 mm apart — a crack through two rows in the plaster))
  const n = out.length, d = (x) => avoid.reduce((m, a) => Math.min(m, Math.abs(a - x)), Infinity);
  if (n >= 2) {
    const a = out[n - 2][0], j = out[n - 1][0];
    if (out[n - 1][1] - j < MINP - 1e-9 || d(j) < MINP - 1e-9) {
      const x0 = Math.max(a + MINP, hi - B), x1 = Math.min(hi - MINP, a + B), mid = (a + hi) / 2;
      let m = mid;
      if (x1 >= x0) { let bs = -Infinity; for (let x = x0; x <= x1 + 1e-9; x += MM(10)) { const sc = Math.min(d(x), MM(400)) - 1e-3 * Math.abs(x - mid); if (sc > bs) { bs = sc; m = x; } } }
      out.splice(n - 2, 2, [a, m], [m, hi]);
    }
  }
  return out;
}
const isSlim = (F) => F.a1 - F.a0 + 2 * OFF.eps <= MM(FACADE.epsW) + MM(1);
// is a short piece at the top of this face cut in two halves with the one under it: a wide face — always; a slim one — with a neighbour of the
// same top that is
function topCut(F, seen = new Set()) {
  if (!isSlim(F)) return true; seen.add(F);
  return [F.cn0, F.cn1].some((c) => c && !seen.has(c.G) && Math.abs(c.G.y1 - F.y1) < MM(20) && topCut(c.G, seen));
}
export function epsRows(F) {
  // (a recess's ceiling: its boards to the slab's edge only — its coats on under the front's boards: F.epsY; the splash zone: XPS rows
  // under F.xps, ≤ 600 each, the EPS's from its top — 380)
  const XT = F.xps != null && F.xps > (F.epsY?.[0] ?? F.y0) + MM(1) ? F.xps : null;
  const Y0 = XT ?? F.epsY?.[0] ?? F.y0, H = MM(FACADE.epsW), base = F.epsY ? Y0 : F.base ?? F.y0, top = F.epsY ? F.epsY[1] : F.top ? Math.max(F.y1, ...F.top.map((q) => q[1])) : F.y1;
  const rows = [];
  for (let k = Math.max(0, Math.floor((Y0 - base) / H + 1e-9)); base + k * H < top - MM(1); k++) if (Math.min(top, base + (k + 1) * H) > Math.max(Y0, base + k * H) + MM(1)) rows.push([Math.max(Y0, base + k * H), Math.min(top, base + (k + 1) * H), k]);   // (no row of nothing over a face all XPS)
  // (a face narrower than a board's height — a wall's end, a cheek: the short piece and the one next to it one board stood on end, ≤ 1000 —
  // not two halves with a joint of their own off the walls' rows)
  // (not round a corner: there its rows go on the neighbour's line, the joints with its — the realist, 2026-12-15)
  // (but its top where the walls round the corner go on higher: they have no cut there, two halves put a joint 175 off theirs — one board on
  // end again, 434)
  const slim = isSlim(F), narrow = slim && !F.cn0 && !F.cn1;
  if (rows.length >= 2) {
    for (const end of [1, 0]) {
      const i = end ? rows.length - 1 : 0, j = end ? i - 1 : 1, p = rows[i], q = rows[j];
      if (!p || !q || p[1] - p[0] >= MINP - 1e-9) continue;
      const a = Math.min(p[0], q[0]), b = Math.max(p[1], q[1]), m = (a + b) / 2;
      if ((narrow || (end && slim && !topCut(F))) && b - a <= MM(FACADE.epsL) + MM(1)) rows.splice(Math.min(i, j), 2, [a, b, Math.min(p[2], q[2])]);
      else rows.splice(Math.min(i, j), 2, [a, m, Math.min(p[2], q[2])], [m, b, Math.max(p[2], q[2])]);
    }
  }
  if (XT != null) {
    const y0 = F.epsY?.[0] ?? F.y0, n = Math.max(1, Math.ceil((XT - y0) / MM(FACADE.xpsW) - 1e-6)), h = (XT - y0) / n, kTop = rows.length ? rows[0][2] : Math.floor((XT - base) / H);
    for (let i = n - 1; i >= 0; i--) rows.unshift([y0 + i * h, y0 + (i + 1) * h, kTop - (n - i), 'x']);
  }
  return rows;
}
// a row's boards [x0, x1, notch?]: laid by the turn of the band of the base line's grid most of the row is in; a row over two bands
// (merged at a face's top under the other face's rows) — its end board notched at the grid line: round the corner only in its own band,
// the other wall's board in the other (notch: { g, x0, x1 } — its ends above g)
// a band of the face's rows (k from its base): the ends (run on round a corner in turn) and the pieces — the joints off the band's under
// it as laid and the joints of the one over it as they would be laid (that one's end is then laid off these): bottom up, kept per face
const _bands = new WeakMap();
// (round to a reveal's 30 mm board (F.cnX.G.isRev): on over its end in every row by its 30 — the realist, 2026-12-15)
// (a gable's rows over the top of the wall round the corner: no board of that wall to meet — every row runs on by its thickness; every other
// one stopped flush, a stepped gap under the eaves, 426)
const overNb = (F, cn, k) => !!F.topAt && !!cn && (F.base ?? F.y0) + k * MM(FACADE.epsW) + MM(1) > Math.max(cn.G.y1, ...(cn.more || []).map((q) => q.G.y1));
function bandEnds(F, k) { const end = (e) => { const cn = e ? F.cn1 : F.cn0; return cn?.G.isRev ? MM(30) : cn?.G.revCut ? 0 : overNb(F, cn, k) || runOn(F, e, k) ? cn.run ?? OFF.eps : 0; }; return [F.a0 - end(0), F.a1 + end(1)]; }
// a row of XPS (1200 × 600): its joints as far as can be off those of the row over it (the realist: ≥ 200) — the first board's length
// tried every 50 mm; its ends round the corners by the row's band as the EPS's
function xpsRow(F, row) {
  const [t0, t1, k] = row, B = MM(FACADE.xpsL), fw = (kk) => { const [lo, hi] = bandEnds(F, kk); return F.ru > 0 ? [lo, hi] : [-hi, -lo]; };
  const rows = epsRows(F), up = rows.find((r) => r[0] >= t1 - MM(1));
  const over = up ? (up[3] === 'x' ? xpsRow(F, up) : epsRow(F, up)).slice(1).map((p) => (F.ru > 0 ? p[0] : -p[0])) : [];
  // (and off the joints of the XPS on a slab's edge right under it, in nearly its plane: no cross joint)
  if (F.under && !up?.[3] && rows[0] && t0 <= rows[0][0] + MM(1)) { const G = F.under, rg = epsRows(G), top = rg.at(-1); if (top) for (const p of epsRow(G, top).slice(1)) over.push(F.ru > 0 ? p[0] : -p[0]); }
  // (round a corner to a wall with no XPS there — a room's, a recess's: its row takes the turn of the bond's band, not the XPS's own (−1) — both were
  // flush, a hole 100 × 100 up the corner, 436)
  const eps = (e) => { const cn = e ? F.cn1 : F.cn0; return !!cn && !cn.G.isRev && !cn.G.revCut && !epsRows(cn.G).some((r) => r[3] === 'x' && r[1] > t0 + MM(1) && r[0] < t1 - MM(1)) && epsRows(cn.G).some((r) => r[1] > t0 + MM(1) && r[0] < t1 - MM(1)); };
  const own = bandEnds(F, k), alt = bandEnds(F, rowBand(F, row)), E = [0, 1].map((e) => (eps(e) ? alt : own)[e]);
  const [lo, hi] = F.ru > 0 ? E : [-E[1], -E[0]];
  let best = null, bs = -Infinity;
  for (let f = MM(300); f <= B + 1e-9; f += MM(50)) {
    const ps = pieces(lo, hi, f, B, over), j = ps.slice(1).map((p) => p[0]);
    const d = j.reduce((m, x) => Math.min(m, ...over.map((o) => Math.abs(o - x))), Infinity), sc = Math.min(d, MM(600)) - 1e-4 * Math.abs(f - B);
    if (sc > bs) { bs = sc; best = ps; }
  }
  return F.ru > 0 ? best : best.map(([p, q]) => [-q, -p]).reverse();
}
// who goes round the corner e in the row [t0, t1] (own band k): [[y0, y1, runs]…] from the bottom — the realist, 434: a board has no notch where the
// rows of both walls are one. A slim face (a wall's end 300 wide, its top one board on end) and the front over a recess lead: their boards whole,
// round the corner or flush; the wall beside them has the rest. null: the bands' turns with a notch, as before (rows that differ, no leader)
const leads = (F) => F.overOpen != null || isSlim(F);
function turnAt(F, e, t0, t1, k) {
  const cn = e ? F.cn1 : F.cn0; if (!cn || cn.G.isRev || cn.G.revCut || F.topAt || cn.G.topAt) return null;
  if (F.overOpen != null) return [[t0, t1, true]];
  const all = [cn.G, ...(cn.more || []).map((q) => q.G)], L = leads(F) ? [] : all.filter(leads), par = !!runOn(F, e, k);
  if (leads(F) && !leads(cn.G)) return [[t0, t1, par]];
  if (!L.length || leads(F)) return epsRows(cn.G).some((q) => Math.abs(q[0] - t0) < MM(2) && Math.abs(q[1] - t1) < MM(2) && q[2] === k) ? [[t0, t1, par]] : null;
  // (the leaders' rows over this one: the rest of it is this wall's; past them — by the band)
  const own = (G, q) => (G.overOpen != null ? true : !!runOn(G, Math.abs(G.a0 - cn.aF) < Math.abs(G.a1 - cn.aF) ? 0 : 1, rowBand(G, q)));
  const cut = L.flatMap((G) => epsRows(G).map((q) => [Math.max(q[0], t0), Math.min(q[1], t1), !own(G, q)])).filter((q) => q[1] - q[0] > MM(3)).sort((p, q) => p[0] - q[0]), out = [];
  const put = (a, b, v) => { if (b - a < MM(3)) return; const l = out.at(-1); if (l && l[2] === v) l[1] = b; else out.push([a, b, v]); };
  let y = t0; for (const [a, b, v] of cut) { if (b <= y) continue; put(y, a, par); put(Math.max(a, y), b, v); y = b; } put(y, t1, par);
  return out;
}
// the band of the bond a row is laid by (two halves of the last two rows are two bands, a row over a grid line — the band most of it is in)
function rowBand(F, [t0, t1, k0]) {
  const H = MM(FACADE.epsW), base = F.base ?? F.y0, band = (y) => Math.floor((y - base) / H + 1e-6), b0 = band(t0), b1 = band(t1 - 1e-6);
  return b1 > b0 ? (k0 === b0 || k0 === b1 ? k0 : (base + b1 * H - t0 >= t1 - base - b1 * H ? b0 : b1)) : b0;
}
function bandPieces(F, k, ends = null) {
  if (ends) { const [d0, d1] = bandEnds(F, k); if (Math.abs(ends[0] - d0) < 1e-9 && Math.abs(ends[1] - d1) < 1e-9) ends = null; }
  const B = MM(FACADE.epsL), key = [F.a0, F.a1, F.ru, F.cn0?.run, F.cn1?.run, !!F.cn0, !!F.cn1, F.base ?? F.y0].join();
  let m = _bands.get(F); if (!m || m.key !== key) _bands.set(F, m = { key, k: new Map() });
  const kk0 = ends ? k + ':' + ends.join() : k; if (m.k.has(kk0)) return m.k.get(kk0);
  const fw = (kk) => { const [lo, hi] = bandEnds(F, kk); return F.ru > 0 ? [lo, hi] : [-hi, -lo]; }, inner = (ps) => ps.slice(1).map((p) => p[0]);
  const k0 = Math.max(0, Math.floor((F.y0 - (F.base ?? F.y0)) / MM(FACADE.epsW) + 1e-9));
  const below = k > k0 ? inner(bandPieces(F, k - 1)).map((x) => (F.ru > 0 ? x : -x)) : [];
  const [ul, uh] = fw(k + 1), up = inner(pieces(ul, uh, (k + 1) % 2 ? B / 2 : B, B)).slice(0, -1);
  const [lo, hi] = ends ? (F.ru > 0 ? ends : [-ends[1], -ends[0]]) : fw(k), ps = pieces(lo, hi, k % 2 ? B / 2 : B, B, [...below, ...up]);
  const out = F.ru > 0 ? ps : ps.map(([p, q]) => [-q, -p]).reverse();
  m.k.set(kk0, out); return out;
}
// a slab's edge, a face of its own, one strip (the realist, 2026-12-15): its joints ≥ 200 off the joints of the walls' rows over and under it
// (F.edgeNb), no piece under 300 — the first board's length tried every 50 mm, as xpsRow; its ends round the corners by its band
const _edge = new WeakMap();
function edgeRow(F, row) {
  const [t0, t1, k] = row, B = MM(FACADE.epsL), key = [t0, t1, k, F.a0, F.a1].join();
  let m = _edge.get(F); if (!m || m.key !== key) { m = { key, v: null }; _edge.set(F, m); } else if (m.v) return m.v;
  const over = [];
  for (const { G, up } of F.edgeNb || []) {
    const rg = epsRows(G), r = up ? rg[0] : rg.at(-1); if (!r) continue;
    const kk = G.ux * F.ux + G.uz * F.uz > 0 ? 1 : -1;
    for (const p of epsRow(G, r).slice(1)) over.push(F.ru > 0 ? kk * p[0] : -kk * p[0]);
  }
  const be = bandEnds(F, k), at = (e) => { const T = turnAt(F, e, t0, t1, k), cn = e ? F.cn1 : F.cn0; if (!T?.length) return be[e]; const w = T.reduce((q, v) => (v[1] - v[0] > q[1] - q[0] ? v : q))[2] ? cn.run ?? OFF.eps : 0; return e ? F.a1 + w : F.a0 - w; };
  const [lo0, hi0] = [at(0), at(1)], [lo, hi] = F.ru > 0 ? [lo0, hi0] : [-hi0, -lo0], MIN = MM(300);
  let best = null, bs = -Infinity;
  for (let f = MIN; f <= B + 1e-9; f += MM(50)) {
    const ps = pieces(lo, hi, f, B, over), j = ps.slice(1).map((p) => p[0]);
    const short = ps.length > 1 && ps.some((p) => p[1] - p[0] < MIN - 1e-9);
    const d = j.reduce((mm, x) => Math.min(mm, ...over.map((o) => Math.abs(o - x))), Infinity), sc = Math.min(d, MM(600)) - (short ? 1e3 : 0) - 1e-4 * Math.abs(f - B);
    if (sc > bs) { bs = sc; best = ps; }
  }
  return (m.v = F.ru > 0 ? best : best.map(([p, q]) => [-q, -p]).reverse());
}
export function epsRow(F, row) {
  if (Array.isArray(row) && row[3] === 'x') return xpsRow(F, row);
  if (Array.isArray(row) && F.coatOnly && F.conc && F.edgeNb) return edgeRow(F, row);
  const [t0, t1, k0] = Array.isArray(row) ? row : [null, null, row], H = MM(FACADE.epsW), base = F.base ?? F.y0;
  const band = (y) => Math.floor((y - base) / H + 1e-6);
  let k = k0, g = null, kb = null;
  if (t0 != null) {
    const b0 = band(t0), b1 = band(t1 - 1e-6);
    // (the row's own band as epsRows gave it — two halves of the last two rows are two bands of the bond, not one: their joints apart (379))
    if (b1 > b0) { g = base + b1 * H; const own = k0 === b0 || k0 === b1 ? k0 : (g - t0 >= t1 - g ? b0 : b1); k = own; kb = own === b0 ? b1 : b0; } else k = b0;
  }
  const dflt = bandEnds(F, k), alt = kb != null ? bandEnds(F, kb) : dflt, T = t0 != null ? [turnAt(F, 0, t0, t1, k), turnAt(F, 1, t0, t1, k)] : [null, null];
  // (each end: where the row's board ends, and — a notch — where above / below the line g)
  const E = [0, 1].map((e) => { const cn = e ? F.cn1 : F.cn0, w = (v) => (e ? F.a1 + (v ? cn.run ?? OFF.eps : 0) : F.a0 - (v ? cn.run ?? OFF.eps : 0)), q = T[e];
    if (!q) return { x: dflt[e], n: g != null && alt[e] !== dflt[e] ? { g, lowMain: kb > k, x: alt[e] } : null };
    if (q.length === 1) return { x: w(q[0][2]), n: null };
    const lowMain = q[0][1] - q[0][0] >= q[1][1] - q[1][0]; return { x: w(q[lowMain ? 0 : 1][2]), n: { g: q[0][1], lowMain, x: w(q[lowMain ? 1 : 0][2]) } }; });
  let ps = bandPieces(F, k, [E[0].x, E[1].x]).map((p) => [...p]);
  // (one line of a notch a board: both ends of one board notched at two heights — the first's)
  const N = [E[0].n, E[1].n];
  if (N[0] || N[1]) ps = ps.map((p, i) => {
    const a = i === 0 ? N[0] : null, b = i === ps.length - 1 ? N[1] : null, m = a || b; if (!m) return p;
    const both = a && b && Math.abs(a.g - b.g) < MM(2) && a.lowMain === b.lowMain;
    return [p[0], p[1], { g: m.g, lowMain: m.lowMain, x0: a ? a.x : p[0], x1: b && (!a || both) ? b.x : p[1] }];
  });
  return ps;
}
export function slotAt(F, a, y, kind, mod = [1000, 500]) {
  if (kind === 'eps') {
    const rows = epsRows(F); if (!rows.length) return [a, y, a, y];
    const r = rows.find((q) => y < q[1] - 1e-9) || rows.at(-1), ps = epsRow(F, r);
    const p = ps.find((q) => a < q[1] - 1e-9) || ps.at(-1), n = p[2];
    // ([6…8]: a notch — above (lowMain) or below the line g its ends are [7]…[8])
    return [p[0], r[0], p[1], r[1], p[0], p[1], ...(n ? [n.g, n.x0, n.x1, n.lowMain ? 1 : 0] : [])].map((v) => +v.toFixed(6));
  }
  const [L, H] = kind === 'pan' ? mod : [FACADE.epsL, FACADE.epsW], e = ext(F, kind === 'pan' ? OFF.pan : OFF.eps);
  const row = Math.floor((y - e[1]) / MM(H)), off = kind === 'eps' && row % 2 ? MM(L / 2) : 0;
  // (counted from the left end as seen from outside)
  const fromLeft = F.ru > 0, base = fromLeft ? e[0] - off : e[2] + off, col = Math.floor((fromLeft ? a - base : base - a) / MM(L));
  const s0 = fromLeft ? base + col * MM(L) : base - (col + 1) * MM(L), t0 = e[1] + row * MM(H);
  return [s0, t0, s0 + MM(L), t0 + MM(H)].map((v) => +v.toFixed(6));
}
// the lines of the rails (along the face, model): every 600 mm from the face's left end (as seen
// from outside) — the panels' joints fall on every other one — the ends 40 mm in
export function railCols(F) {
  // (the end lines on the wall itself, 60 mm in from its corner — the brackets go on the masonry;
  // the panels' ends run on past them round the corner)
  const e = ext(F, OFF.vent), w = ext(F, 0), lo = Math.max(e[0], w[0]) + MM(60), hi = Math.min(e[2], w[2]) - MM(60), C = MM(VENT_SUB.col), out = [], fromLeft = F.ru > 0;
  for (let k = 0; ; k++) {
    let a = fromLeft ? e[0] + k * C : e[2] - k * C;
    if (fromLeft ? a > e[2] + MM(1) : a < e[0] - MM(1)) break;
    a = Math.max(lo, Math.min(hi, a));
    if (!out.some((c) => Math.abs(c - a) < MM(90))) out.push(+a.toFixed(6));
  }
  // (and one more each side of an opening, 70 mm off its jamb: the cut panels by it rest on it —
  // in a narrow pier between two windows both, however close)
  if (F.frame) {
    // (a frame: the lines on the columns' axes; on the slab's band between them short rails every 600 — the panels over the glass need two;
    // none by the openings — the column's edge is there)
    out.length = 0; for (const a of F.colAx || []) out.push(+a.toFixed(6));
    for (let a = w[0] + MM(60); a < w[2] - MM(59); a += MM(600)) if (!out.some((c) => Math.abs(c - a) < MM(250))) out.push(+a.toFixed(6));
    const last = w[2] - MM(60); if (!out.some((c) => Math.abs(c - last) < MM(250))) out.push(+last.toFixed(6));
    return out.sort((p, q) => p - q);
  }   // (a frame: the lines on the columns' axes; none by the openings — the column's edge is there)
  for (const h of F.holes) for (const a of [h[0] - MM(70), h[2] + MM(70)]) if (a > lo - MM(1) && a < hi + MM(1) && !out.some((c) => Math.abs(c - a) < MM(90))) out.push(+a.toFixed(6));
  return out.sort((p, q) => p - q);
}
// the heights of the brackets on a rail's line: 300 mm up from the face's bottom, every 800; and
// 150 mm under a sill / over a head, 200 under the top — a short stretch (over a window, a low
// wall) gets two at the least, as a rail needs
// a bracket's anchor on a frame's face: in the concrete, ≥ 50 mm from its edges (the realist: the edge spalls)
export const onSolid = (F, a, y, m = MM(50)) => !F.solid || (F.topAt && y < F.topAt(a) - m && y > bareRegion(F).at(-1)[1] - m && a > F.a0 + m && a < F.a1 - m) || F.solid.some((q) => a > q[0] + m && a < q[2] - m && y > q[1] + m && y < q[3] - m);
export function bracketRows(F) {
  const out = [], add = (y) => { if (y > F.y0 + MM(100) && y < F.y1 - MM(100) && !out.some((q) => Math.abs(q - y) < MM(300))) out.push(+y.toFixed(6)); };
  for (let y = F.y0 + MM(VENT_SUB.row0); y < F.y1 - MM(100); y += MM(VENT_SUB.row)) add(y);
  for (const h of F.holes) { add(h[1] - MM(150)); add(h[3] + MM(150)); }
  if (F.frame && F.slabY) { out.length = 0; for (let y = F.y0 + MM(VENT_SUB.row0); y < F.slabY[0] - MM(150); y += MM(VENT_SUB.row)) out.push(+y.toFixed(6)); out.push(+((F.slabY[0] + F.slabY[1]) / 2).toFixed(6)); return out.sort((p, q) => p - q); }   // (a frame: on the columns every 800, one row on the slab's edge — its middle, 100 off its arrises)
  add(F.y1 - MM(200));
  return out.sort((p, q) => p - q);
}
// a slot of the wool (staggered by half) or of a ventilated panel (its own size), from the face's
// bottom and its left end
export function ventSlot(F, a, y, kind, mod) {
  const [L, H] = kind === 'mw' ? [VENT_SUB.mwL, VENT_SUB.mwW] : mod, e = ext(F, kind === 'mw' ? OFF.mw : OFF.vent);
  const row = Math.floor((y - e[1]) / MM(H)), off = kind === 'mw' && row % 2 ? MM(L / 2) : 0, fromLeft = F.ru > 0;
  const base = fromLeft ? e[0] - off : e[2] + off, col = Math.floor((fromLeft ? a - base : base - a) / MM(L));
  const s0 = fromLeft ? base + col * MM(L) : base - (col + 1) * MM(L), t0 = e[1] + row * MM(H);
  return [s0, t0, s0 + MM(L), t0 + MM(H)].map((v) => +v.toFixed(6));
}
// whether the panel (its pieces as cut to the face: by an opening it is shorter) rests on rails: in
// it (a joint rail at its edge counts) running over most of its height — two, a narrow strip one
export function railsHold(rec, pieces, F = null) {
  if (!pieces.length) return false;
  // (each piece as cut — by an opening a panel falls into strips: each on its own rails)
  return pieces.every(([a0, y0, a1, y1]) => {
    if (a1 - a0 < MM(60) || y1 - y0 < MM(60)) return true;
    const n = (rec?.rl || []).filter(([a, r0, r1]) => a >= a0 - MM(5) && a <= a1 + MM(5) && Math.min(r1, y1) - Math.max(r0, y0) > Math.min(y1 - y0, MM(300)) * 0.6).length;
    return n >= (a1 - a0 < MM(F?.frame ? 700 : 450) ? 1 : y1 - y0 <= MM(330) ? Math.max(1, Math.floor((a1 - a0) / MM(700))) : 2);   // (a low strip — a slab's band over glass: on its short rails, one per 600)
  });
}
// a board at a corner of the house: never out in the air — round the corner it runs on over the end
// of the other wall's board there by its thickness when that one stops flush with the corner; it
// stops flush itself when the other one runs on over it or is not there yet (that one then runs
// on over this) → its ends along the face [a0, a1]; recFor(G): the record of a face
export function epsTrim(F, s, recFor) {
  let a0 = s[0], a1 = s[2];
  for (const e of [0, 1]) {
    const cn = e ? F.cn1 : F.cn0; if (!cn) continue;
    const end = e ? F.a1 : F.a0, G = cn.G, gEnd = Math.abs(G.a0 - cn.aF) < Math.abs(G.a1 - cn.aF) ? G.a0 : G.a1, hiG = gEnd === G.a1;
    let reach = null;
    // (what is round the corner: its insulation boards, or the wool of a ventilated facade — it stops
    // flush with this wall: the board runs on over its end, the corner closed)
    const RG = recFor(G);
    for (const r of [...(RG?.eps || []), ...(RG?.mw || []).map((q) => { const c = cutPiece(G, q, OFF.mw)[0]; return c || q; })]) {
      if (Math.min(r[3], s[3]) - Math.max(r[1], s[1]) <= MM(20)) continue;
      const lo = typeof r[4] === 'number' ? Math.max(r[0], r[4]) : r[0], hi = typeof r[4] === 'number' ? Math.min(r[2], r[5]) : r[2];
      if (lo > gEnd + OFF.eps + MM(5) || hi < gEnd - OFF.eps - MM(5)) continue;
      const q = hiG ? hi - gEnd : gEnd - lo; reach = reach == null ? q : Math.max(reach, q);
    }
    const over = reach != null && reach > -MM(5) && reach < OFF.eps * 0.5;   // (the other stops flush: this one runs on over it)
    const lim = over ? (e ? end + OFF.eps : end - OFF.eps) : end;
    if (e) a1 = Math.min(a1, lim); else a0 = Math.max(a0, lim);
  }
  return [+a0.toFixed(6), +a1.toFixed(6)];
}
// at a corner, the ends of the other wall's boards where they run on round it — over this face's
// end, in its plane: the glue, the mesh, the plaster of this face go on over them (the corner is
// plastered round, not left with the insulation's end showing) → rects on F
export function cornerEnds(F, recFor) {
  const out = [];
  if (!recFor) return out;
  for (const e of [0, 1]) {
    const cn = e ? F.cn1 : F.cn0; if (!cn) continue;
    const end = e ? F.a1 : F.a0;
    for (const { G, aF } of [cn, ...(cn.more || [])]) {
      const gEnd = Math.abs(G.a0 - aF) < Math.abs(G.a1 - aF) ? G.a0 : G.a1, hiG = gEnd === G.a1;
      for (const r of recFor(G)?.eps || []) for (const q of cutPiece(G, r, OFF.eps)) {
        if ((hiG ? q[2] - gEnd : gEnd - q[0]) < OFF.eps * 0.5) continue;
        out.push(e ? [end, q[1], end + OFF.eps, q[3]] : [end - OFF.eps, q[1], end, q[3]]);
      }
    }
  }
  return out;
}
// ALL the insulation in the plane of a face, as rects on it: its own boards (cut as they are) and
// the ends of the other walls' boards round its corners. Every check of "is there insulation here"
// (the glue, the mesh, the panels, how much is left) goes through this one — not the boards alone
export function epsOn(F, rec, recFor) { return [...(rec?.eps || []).flatMap((q) => cutPiece(F, q, OFF.eps)), ...cornerEnds(F, recFor)]; }
// the reveals of a window run in from the wall's face to its frame (it stands 70 mm in, windows.js)
const REVEAL = MM(68);
export const sameSlot = (p, q) => Math.abs(p[0] - q[0]) < MM(2) && Math.abs(p[1] - q[1]) < MM(2);

// ---- the model of a face ------------------------------------------------------------------------
class Geo {
  constructor() { this.p = []; this.uv = []; }
  // a quad P0..P3 (corners in turn) facing n, its uvs
  quad(P, U, n) {
    const e1 = [P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]], e2 = [P[2][0] - P[0][0], P[2][1] - P[0][1], P[2][2] - P[0][2]];
    const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const o = cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] >= 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
    for (const k of o) { this.p.push(...P[k]); this.uv.push(...U[k]); }
  }
  mesh(mat) {
    if (!this.p.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; return m;
  }
}
// A reveal's own light from the sky (448). The sky's picture lights a face by the way it looks only: a jamb looking along the wall towards the bright
// side of the sky shone as in the sun on a wall in the shade (it was not the shadow map — the sun did not reach it). In truth the leaf closes that half
// of the sky: a reveal sees only what is before the wall. So it takes the sky's light the wall takes (aOut.xyz — the way the wall looks), less of it
// the deeper it lies (aOut.w — REV_SKY at the frame and at the wall's face). The sun and its shadow stay as they were.
export const REV_SKY = [0.55, 0.9];
const REVM = new Map();
function revMat(m) {
  let r = REVM.get(m); if (r) return r;
  // (wet in the rain with its wall — sky.js darkens the wall's own colour and roughness: these are the same ones, not a copy taken in the rain)
  r = m.clone(); r.name = 'reveal'; r.color = m.color; r.userData.noWet = true; Object.defineProperty(r, 'roughness', { get: () => m.roughness, set() {} });
  r.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aOut; varying vec4 vOut;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOut = vec4(normalize(normalMatrix * aOut.xyz), aOut.w);');
    // (the coat's own relief kept: the bump of its normal added to the way the wall looks)
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vOut;')
      .replace('#include <lights_fragment_maps>', '{ vec3 ownN = geometryNormal; geometryNormal = normalize(normalize(vOut.xyz) + ownN - nonPerturbedNormal);\n' + THREE.ShaderChunk.lights_fragment_maps + '\ngeometryNormal = ownN; }\n#if defined( USE_ENVMAP ) && defined( STANDARD )\niblIrradiance *= vOut.w; radiance *= vOut.w;\n#endif');
  };
  r.customProgramCacheKey = () => 'reveal';
  REVM.set(m, r); return r;
}
// a mesh of an opening's reveals (its quads turned into the opening), from rv in to o1 out of the wall's face
function revMesh(geo, F, m, rv, o1) { const h = geo.mesh(m); return h && revLit(h, F, rv, o1); }
function revLit(h, F, rv, o1) {
  h.material = revMat(h.material);
  const p = h.geometry.attributes.position, q = h.geometry.attributes.normal, a = new Float32Array(p.count * 4), P0 = W(F, 0, 0, 0), P1 = W(F, 0, 0, 1), n = P1.map((v, i) => v - P0[i]);   // (W: a face turned in its place too)
  for (let i = 0; i < p.count; i++) {
    const own = q.getX(i) * n[0] + q.getY(i) * n[1] + q.getZ(i) * n[2] > 0.5 || q.getY(i) > 0.5, off = (p.getX(i) - P0[0]) * n[0] + (p.getY(i) - P0[1]) * n[1] + (p.getZ(i) - P0[2]) * n[2], k = Math.max(0, Math.min(1, (off + rv) / (o1 + rv)));
    a.set(own ? [q.getX(i), q.getY(i), q.getZ(i), 1] : [...n, REV_SKY[0] + (REV_SKY[1] - REV_SKY[0]) * k], i * 4);
  }
  h.geometry.setAttribute('aOut', new THREE.BufferAttribute(a, 4)); return h;
}
const MATS = {};
function mat(key, make) { return MATS[key] || (MATS[key] = make()); }
function stdMat(t, extra = {}, po = 0) {
  const m = new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.normalMap, roughness: t.roughness ?? 0.9, metalness: t.metalness ?? 0, ...extra });
  if (po) { m.polygonOffset = true; m.polygonOffsetFactor = -po; m.polygonOffsetUnits = -2 * po; }
  return m;
}
// a sheet on the face over rects at `off`, the uv: (a, y) / the tile (mm), from an origin
function sheet(geo, F, rects, off, tile, o = [0, 0], rot = false) {
  const n = [F.sg * F.nx, 0, F.sg * F.nz];
  for (const r of rects.flatMap((q) => slant(F, q))) {
    const cs = [[r[0], r[2]], [r[1], r[2]], [r[1], r[4]], [r[0], r[3]]];
    geo.quad(cs.map(([a, y]) => W(F, a, y, off)), cs.map(([a, y]) => { const u = F.ru * (a - o[0]) / MM(tile[0]), v = (y - o[1]) / MM(tile[1]); return rot ? [v, -u] : [u, v]; }), n);
  }
}
// a board: the front at off1, the edges back to off0
// (met: the pieces of the face's boards — a side along another board is not drawn: in the shade its lit cut shone through the joint as a white line;
// behind the joint the board goes on 3 mm, 2 under the face — no light through the hairline between two pieces — 434)
const along = (R, q, i) => {   // is the side i (0: low a, 1: bottom, 2: high a, 3: top) of the piece q on other pieces over its whole length
  const v = i % 2 === 0, lo = v ? q[1] : q[0], hi = v ? q[3] : q[2], x = q[i], o = (i + 2) % 4, e = MM(1.5), iv = [];
  for (const p of R) if (p !== q && Math.abs(p[o] - x) < e) { const a = v ? p[1] : p[0], b = v ? p[3] : p[2]; if (b > lo && a < hi) iv.push([a, b]); }
  iv.sort((a, b) => a[0] - b[0]); let c = lo; for (const [a, b] of iv) { if (a > c + e) return false; c = Math.max(c, b); } return c >= hi - e;
};
// where a board's tile begins: its own corner; a strip sawn along a sheet of XPS on a slab's edge — from between the sheet's two prints (the realist,
// 435: «1200×600×100» stood on a strip 200 high)
const tileAt = (F, s) => [F.ru > 0 ? s[0] : s[2], s[1] - (F.ledge && s[3] - s[1] <= MM(260) ? MM(FACADE.xpsW * 0.33) : 0)];
function board(geo, F, rects, off0, off1, tile, o = [0, 0], met = null) {
  sheet(geo, F, rects, off1, tile, o);
  const u = [F.ux, 0, F.uz];
  for (const q of rects) {
    const hid = met ? [0, 1, 2, 3].map((i) => along(met, q, i)) : [], g = MM(3);
    const l0 = hid[0] || (met && F.cn0 && Math.abs(q[0] - F.a0) < MM(1)), l1 = hid[2] || (met && F.cn1 && Math.abs(q[2] - F.a1) < MM(1));   // (a corner: into the next wall's board)
    if (l0 || l1 || hid[1] || hid[3]) sheet(geo, F, [[q[0] - (l0 ? g : 0), q[1] - (hid[1] ? g : 0), q[2] + (l1 ? g : 0), q[3] + (hid[3] ? g : 0)]], off1 - MM(2), tile, o);
  for (const r of slant(F, q)) {
    // [a0, a1, y0, top at a0, top at a1]: the bottom, the top (along a slope), the ends
    // (the cut: the same grain as the face, at its scale — along a by the face's tile, across by the depth; not one tile's strip stretched
    // over the edge in streaks — the realist, 2026-12-15)
    const T0 = MM(tile[0]), T1 = MM(tile[1]), e = (pts, n) => geo.quad(pts.map(([a, y, f]) => W(F, a, y, f)), pts.map(([a, y, f]) => (n[1] ? [F.ru * (a - o[0]) / T0, f / T1] : [f / T0 + 0.3, (y - o[1]) / T1])), n);   // (+0.3: past the print of the face — it ran over the cut, 434)
    if (!hid[1]) e([[r[0], r[2], off0], [r[1], r[2], off0], [r[1], r[2], off1], [r[0], r[2], off1]], [0, -1, 0]);
    if (!hid[3]) e([[r[0], r[3], off0], [r[1], r[4], off0], [r[1], r[4], off1], [r[0], r[3], off1]], [0, 1, 0]);
    if (!hid[0] && r[3] > r[2] + 1e-7) e([[r[0], r[2], off0], [r[0], r[3], off0], [r[0], r[3], off1], [r[0], r[2], off1]], u.map((v) => -v));
    if (!hid[2] && r[4] > r[2] + 1e-7) e([[r[1], r[2], off0], [r[1], r[4], off0], [r[1], r[4], off1], [r[1], r[2], off1]], u);
  }
  }
}
// XPS: a plate 600 high four (¼ and ¾ each way: ~5,5 a m²), a strip under 400 two (¼, ¾ along), ≥ 50 off its edges, ≥ 100 off the
// masonry's ends (the realist 380)
// (a board's pieces that lie on each other — cut by the masonry's bands — are one board: each band's strip got a middle and joints of its own,
// three times the dowels — the realist, 426)
function wholePieces(P) {
  const out = P.map((q) => q.slice(0, 4)), e = MM(3), eq = (a, b) => Math.abs(a - b) < e;
  for (let go = true; go;) { go = false; for (let i = 0; i < out.length && !go; i++) for (let j = 0; j < out.length; j++) { if (i === j) continue; const p = out[i], q = out[j];
    if ((eq(p[0], q[0]) && eq(p[2], q[2]) && q[1] >= p[1] - e && q[1] <= p[3] + e) || (eq(p[1], q[1]) && eq(p[3], q[3]) && q[0] >= p[0] - e && q[0] <= p[2] + e)) { out[i] = [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[2], q[2]), Math.max(p[3], q[3])]; out.splice(j, 1); go = true; break; } } }
  return out;
}
function xpsDowels(F, s) {
  const out = [], lo = F.a0 + MM(100), hi = F.a1 - MM(100);
  for (const q of wholePieces(cutPiece(F, s, OFF.eps))) {
    const w = q[2] - q[0], h = q[3] - q[1], xs = w >= MM(450) ? [q[0] + w / 4, q[0] + 3 * w / 4] : [(q[0] + q[2]) / 2], ys = h >= MM(400) ? [q[1] + h / 4, q[1] + 3 * h / 4] : [(q[1] + q[3]) / 2], mine = [];   // (≥ 200 between the plates of a board — the realist)
    for (let a of xs) for (const y of ys) {
      a = Math.min(hi, Math.max(lo, a));
      if (a < q[0] + MM(50) || a > q[2] - MM(50) || F.holes.some((hh) => inR(hh, a, y)) || mine.some(([p, r]) => Math.hypot(p - a, r - y) < MM(200))) continue;
      out.push([a, y]); mine.push([a, y]);
    }
  }
  return out;
}
// the drip flashing on a slab's free edge (the realist 380): galvanised steel 0,7 powder-coated RAL 7016 (matt, not metal): its top 120
// on the concrete + 108 over the insulation, falling 2,5 % outward, the front 50 down 10 off the plaster's face, its foot bent out 10 at
// 35° (the drip); lengths ≤ 2500 lapped 50; a corner mitred 45°, an end against a wall stopped 5 short with a cap; screws Ø 8 every 300
function flashing(group, F, runs = F.flash, sec0 = null) {
  const g = new Geo(), gl = new Geo(), sc = [], y1 = F.y1, T = MM(1);
  const sec = sec0 || [[-MM(120), y1 + MM(6) + T], [OFF.fin + MM(10), y1 + T], [OFF.fin + MM(10), y1 + T - MM(50)], [OFF.fin + MM(10) + MM(8.2), y1 + T - MM(55.7)]];
  const n = [F.sg * F.nx, 0, F.sg * F.nz];
  for (const [p, q, c0, c1] of runs) {
    const L = q - p, k = Math.max(1, Math.ceil(L / MM(2500))), len = L / k;
    for (let i = 0; i < k; i++) {
      const s0 = p + i * len, s1 = i < k - 1 ? s0 + len + MM(50) : q, lift = (i % 2) * MM(0.7);
      // (the ends: at a corner mitred (the span at offset o: to the end ± o, its partner's the same from the other side); against a wall 5 short)
      const e0 = (o) => (i === 0 ? (c0 ? s0 + (OFF.fin - o) : s0 + MM(5)) : s0), e1 = (o) => (i === k - 1 ? (c1 ? s1 - (OFF.fin - o) : s1 - MM(5)) : s1);
      for (let j = 0; j + 1 < sec.length; j++) {
        const [o0, ya] = sec[j], [o1, yb] = sec[j + 1], dy = yb - ya, dO = o1 - o0, nl = Math.hypot(dy, dO), nn = [n[0] * -dy / nl, dO / nl, n[2] * -dy / nl];
        g.quad([W(F, e0(o0), ya + lift, o0), W(F, e1(o0), ya + lift, o0), W(F, e1(o1), yb + lift, o1), W(F, e0(o1), yb + lift, o1)], [[0, 0], [1, 0], [1, 1], [0, 1]], nn);
      }
      if (!c0 && i === 0) g.quad([W(F, e0(OFF.fin), y1 + T, OFF.fin), W(F, e0(OFF.fin + MM(10)), y1 + T, OFF.fin + MM(10)), W(F, e0(OFF.fin + MM(10)), y1 + T - MM(50), OFF.fin + MM(10)), W(F, e0(OFF.fin), y1 + T - MM(50), OFF.fin)], [[0, 0], [1, 0], [1, 1], [0, 1]], [-F.ux, 0, -F.uz]);
      if (!c1 && i === k - 1) g.quad([W(F, e1(OFF.fin), y1 + T, OFF.fin), W(F, e1(OFF.fin + MM(10)), y1 + T, OFF.fin + MM(10)), W(F, e1(OFF.fin + MM(10)), y1 + T - MM(50), OFF.fin + MM(10)), W(F, e1(OFF.fin), y1 + T - MM(50), OFF.fin)], [[0, 0], [1, 0], [1, 1], [0, 1]], [F.ux, 0, F.uz]);
      // (the screws: on the flange's surface at −80 (its slope there), a black EPDM washer Ø14 × 1,5 and a hex head 8 × 5 over it)
      const yf = y1 + T + MM(6) * (OFF.fin + MM(10) - -MM(80)) / (OFF.fin + MM(10) + MM(120)) + lift;
      if (!sec0) for (let a = s0 + MM(150); a < s1 - MM(100); a += MM(300)) sc.push([a, yf]);
      // (a mitred corner: the joint a dark line 0,8 mm)
      for (const [c, e, s2] of [[c0 && i === 0, e0, 1], [c1 && i === k - 1, e1, -1]]) if (c) for (let j = 0; j + 1 < 2; j++) {
        const [oA, yA] = sec[0], [oB, yB] = sec[1], dl = MM(0.4);
        gl.quad([W(F, e(oA) + s2 * -dl, yA + lift + MM(0.3), oA), W(F, e(oA) + s2 * dl, yA + lift + MM(0.3), oA), W(F, e(oB) + s2 * dl, yB + lift + MM(0.3), oB), W(F, e(oB) + s2 * -dl, yB + lift + MM(0.3), oB)], [[0, 0], [1, 0], [1, 1], [0, 1]], [0, 1, 0]);
      }
    }
  }
  const m = g.mesh(mat('flash', () => new THREE.MeshStandardMaterial({ color: 0x383e42, roughness: 0.55, metalness: 0, side: THREE.DoubleSide })));
  if (m) { m.userData.flash = true; group.add(m); }
  const ml = gl.mesh(mat('flashJoint', () => new THREE.MeshStandardMaterial({ color: 0x15181a, roughness: 0.8, side: THREE.DoubleSide }))); if (ml) group.add(ml);
  if (sc.length) {
    const wsh = new THREE.InstancedMesh(new THREE.CylinderGeometry(MM(7), MM(7), MM(1.5), 14), mat('flashWasher', () => new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.85 })), sc.length);
    const hex = new THREE.InstancedMesh(new THREE.CylinderGeometry(MM(4.6), MM(4.6), MM(5), 6), mat('flashScrew', () => new THREE.MeshStandardMaterial({ color: 0x9aa1a6, metalness: 0.6, roughness: 0.4 })), sc.length), m4 = new THREE.Matrix4();
    sc.forEach(([a, yf], i) => { wsh.setMatrixAt(i, m4.makeTranslation(...W(F, a, yf + MM(0.75), -MM(80)))); hex.setMatrixAt(i, m4.makeTranslation(...W(F, a, yf + MM(1.5) + MM(2.5), -MM(80)))); });
    wsh.userData.screws = sc.length; group.add(wsh, hex);
  }
}
// cells cut to the face and the openings
// (a coat's cells (31 mm) cover the face to its edges: a rect of them within a cell of an edge of the face goes on to it — the cells whose
// middles fell outside left a strip of bare insulation up to half a cell at every edge and corner, the realist 380)
// (a bare wall: its coats on the masonry itself — the cells drawn only over the masonry's region of this face (coatRegion.js), each one
// that reaches a cell of the region's edge on to it: no coat in the air past an open corner, none missing at an edge, 2026-12-13)
// (the masonry of a face with its gable: the gable is built with the roof, not of units, so the region of the units stopped at the ring beam — no
// glue, no board of insulation went on over it, the owner 444. Its piece is a rectangle up to the ridge (.gable), cut by the slopes when drawn)
const _bare = new WeakMap();
export function bareRegion(F) {
  const R = F.region; if (!R?.length || !F.topAt) return R;
  let b = _bare.get(R); if (b?.n === R.length) return b.L;
  const top = Math.max(...R.map((q) => q[3])), Y = Math.max(...F.top.map(([, y]) => y)), d = F.sg * (F.gableP - (F.bareOf || F).P), g = [F.a0, top, F.a1, Y]; g.d = Math.abs(d) < MM(1) ? 0 : d; g.e0 = g.e1 = true; g.gable = true;
  b = { n: R.length, L: Y > top + MM(5) ? [...R, g] : R }; _bare.set(R, b); return b.L;
}
export function cellsCut(F, set, off) {
  if (F.bareOf && F.region) return F.region.length ? regionCut(F, set, off) : [];   // (no masonry of its own: no coat — not in the air over its rectangle)
  const e = ext(F, off), C = CELL * 1.01; let out = [];
  for (let r of cellRects(set)) { r = [r[0] - e[0] < C ? Math.min(r[0], e[0]) : r[0], r[1] - e[1] < C ? Math.min(r[1], e[1]) : r[1], e[2] - r[2] < C ? Math.max(r[2], e[2]) : r[2], e[3] - r[3] < C ? Math.max(r[3], e[3]) : r[3]]; out.push(...cutPiece(F, r, off)); }
  // (a recess's ceiling runs in over the cheeks' boards: there its edge lies in the plane of the wall's end — a dark line on the finished end, as long
  // as the boards are thick; 25 back from it, hidden — 434)
  if (F.ceil) { const b = e[3] - MM(25), a0 = F.a0 + OFF.fin, a1 = F.a1 - OFF.fin; out = out.flatMap((q) => (q[3] <= b ? [q] : [[q[0], q[1], q[2], b], [Math.max(q[0], a0), b, Math.min(q[2], a1), q[3]]].filter((v) => v[2] - v[0] > 1e-7 && v[3] - v[1] > 1e-7))); }
  return out;
}
// a coat's pieces drawn, each at its plane's depth (.d: a course set back or a slab's edge standing out on a bare wall)
function sheetD(G, F, rects, off, ...rest) {
  const by = new Map();
  for (const r of rects) { const d = r.d || 0, k = Math.round(d / MM(0.5)); (by.get(k) || by.set(k, { d, l: [] }).get(k)).l.push([r[0], r[1], r[2], r[3]]); }
  for (const { d, l } of by.values()) sheet(G, F, l, off + d, ...rest);
  // (the strips over the steps between pieces of different depth: from the one coat's face to the other's)
  const u = [F.ux, 0, F.uz];
  for (const c of rects.caps || []) {
    const P = c.v ? [[c.at, c.s0, c.d0], [c.at, c.s1, c.d0], [c.at, c.s1, c.d1], [c.at, c.s0, c.d1]] : [[c.s0, c.at, c.d0], [c.s1, c.at, c.d0], [c.s1, c.at, c.d1], [c.s0, c.at, c.d1]];
    const n = c.v ? [u[0] * c.sg, 0, u[2] * c.sg] : [0, c.sg, 0];
    G.quad(P.map(([a, y, d]) => W(F, a, y, off + d)), P.map(([a, y, d]) => [F.ru * a / MM(500), (c.v ? y : d) / MM(500)]), n);
  }
}
function regionCut(F, set, off) {
  // (the cells are allowed when any part of one is over the region (inRegion): their squares cut by it reach its edges — no stretching,
  // which laid two rows over one strip; each piece in its own plane (.d) and, at an end of the masonry (a corner, a reveal, a wall's end),
  // run on by the coat's own thickness: at an outside corner the two coats meet, no open square up the edge — the realist)
  const out = [], e = MM(0.3), th = Math.max(0, off - OFF.eps);
  for (const r of cellRects(set)) for (const q of bareRegion(F)) {
    const c = [Math.max(r[0], q[0]), Math.max(r[1], q[1]), Math.min(r[2], q[2]), Math.min(r[3], q[3])];
    if (!(c[2] - c[0] > 1e-7 && c[3] - c[1] > 1e-7)) continue;
    // (0,3 mm over its neighbours each way: pieces meeting edge to edge left a hairline the masonry showed through)
    const v = [c[0] - (q.e0 && c[0] <= q[0] + 1e-9 ? th : e), c[1] - e, c[2] + (q.e1 && c[2] >= q[2] - 1e-9 ? th : e), c[3] + e];
    v.d = q.d || 0; out.push(v);
  }
  // (a real step between two pieces of different depth (a course set back over 20 mm, a slab's edge standing out): the coat's edge closed
  // over it — a strip from the one plane to the other along their common edge, where both are coated; not an open side, the realist)
  const R = bareRegion(F), has = (a, y) => set.has(ck(Math.floor(a / CELL), Math.floor(y / CELL))), caps = [], g = MM(2);
  for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) {
    const p = R[i], q = R[j], dp = p.d || 0, dq = q.d || 0; if (Math.abs(dp - dq) < MM(1)) continue;
    for (const [A, B, dA, dB] of [[p, q, dp, dq], [q, p, dq, dp]]) {
      // (A's high-a edge on B's low-a edge: an upright strip)
      if (Math.abs(A[2] - B[0]) < g) { const y0 = Math.max(A[1], B[1]), y1 = Math.min(A[3], B[3]), ym = (y0 + y1) / 2;
        if (y1 - y0 > MM(5) && has(A[2] - MM(10), ym) && has(B[0] + MM(10), ym)) caps.push({ v: true, at: A[2], s0: y0, s1: y1, d0: Math.min(dA, dB), d1: Math.max(dA, dB), sg: dA > dB ? 1 : -1 }); }
      // (A's top on B's bottom: a level strip)
      if (Math.abs(A[3] - B[1]) < g) { const a0 = Math.max(A[0], B[0]), a1 = Math.min(A[2], B[2]), am = (a0 + a1) / 2;
        if (a1 - a0 > MM(5) && has(am, A[3] - MM(10)) && has(am, B[1] + MM(10))) caps.push({ v: false, at: A[3], s0: a0, s1: a1, d0: Math.min(dA, dB), d1: Math.max(dA, dB), sg: dA > dB ? 1 : -1 }); }
    }
  }
  out.caps = caps;
  return out;
}
// a cell (its key) over the region of a bare face: any part of it
export function inRegion(F, a0, y0, a1, y1) { return bareRegion(F).some((q) => a1 > q[0] && a0 < q[2] && y1 > q[1] && y0 < q[3] && (!q.gable || y0 < Math.max(F.topAt(a0), F.topAt((a0 + a1) / 2), F.topAt(a1)))); }
// where the dowels of a board go ([a, y] on the face): by the piece as it is on the wall (the realist: the whole board's pattern left
// them 49 mm from a cut, its heads cut by the edge) — an envelope 100 mm in from its edges and one in the middle; a piece under 600 —
// one column in its middle, under 300 high — one row; never within 100 mm of the masonry's end (a corner of aerated block spalls)
// a face of its own (the realist, 2026-12-15): the limits from the edges of its masonry (the region's piece under the board), not the face's
// ends — a slab's edge strip (≤ 350 high): two a piece ≥ 600 (¼, ¾) at mid-height, one a shorter, ~2 a metre; a pier's / a wall end's face
// under 600 wide: one a row on its axis; one under 200 wide or a reveal: none (glued only); a wider one: the «T» with those limits
function ownDowels(F, s) {
  const out = [], m = MM(100), P = cutPiece(F, s, OFF.eps), R = F.region || [];
  if (F.isRev) return out;
  const inReg = (a, y) => R.some((g) => a >= g[0] - 1e-9 && a <= g[2] + 1e-9 && y >= g[1] - 1e-9 && y <= g[3] + 1e-9);
  // (≥ 100 off the masonry's edges every way: the point and the four 100 from it on the masonry)
  const ok = (a, y) => inReg(a, y) && inReg(a - m, y) && inReg(a + m, y) && inReg(a, y - m) && inReg(a, y + m);
  // (the masonry's span along a at a height: the pieces of the region there joined)
  const span = (a, y) => { let lo = a, hi = a; for (let go = true; go;) { go = false; for (const g of R) if (y >= g[1] && y <= g[3] && g[0] < lo - 1e-9 && g[2] >= lo - MM(1)) { lo = g[0]; go = true; } else if (y >= g[1] && y <= g[3] && g[2] > hi + 1e-9 && g[0] <= hi + MM(1)) { hi = g[2]; go = true; } } return [lo, hi]; };
  const band = F.conc && F.y1 - F.y0 <= MM(350);
  for (const q of P) {
    const w = q[2] - q[0], h = q[3] - q[1], my = (q[1] + q[3]) / 2, cx = (q[0] + q[2]) / 2;
    if (!inReg(cx, my)) continue;
    const [lo, hi] = span(cx, my), W = hi - lo;
    const put = (a, y = my) => { if (a >= q[0] + MM(50) && a <= q[2] - MM(50) && (band ? inReg(a, y) && a >= lo + m && a <= hi - m : ok(a, y))) out.push([a, y]); };
    if (W < MM(200) - 1e-9) continue;
    if (band) { if (w >= MM(600) - 1e-9) { put(q[0] + w / 4); put(q[0] + 3 * w / 4); } else put(cx); continue; }
    if (W < MM(600)) { if (h > MM(550)) { put((lo + hi) / 2, q[1] + h / 4); put((lo + hi) / 2, q[3] - h / 4); } else put((lo + hi) / 2); continue; }
    put(Math.min(hi - m, Math.max(lo + m, cx)));
    if (h >= MM(300)) for (const y of [q[1], q[3]]) if (q[0] > lo + 1e-6 && ok(q[0], y)) out.push([q[0], y, 1]);
  }
  return out;
}
export function epsDowels(F, s) {
  // (a board with a notch is one board: its dowels by its body, not by each of its two pieces — 434)
  if (typeof s[6] === 'number' && s[6] > s[1] && s[6] < s[3]) { const a = Math.max(s[4], s[7]), b = Math.min(s[5], s[8]); s = [a, s[1], b, s[3], a, b]; }
  if (F.coatOnly && !F.topAt) return ownDowels(F, s);
  if (isXps(F, s)) return xpsDowels(F, s);
  // (a «T» as on a site (the realist, 379): a plate on each joint where a board's end meets the row line — it holds two or three boards —
  // and one in the board's middle: ~6 a m²; within a metre of a corner three across its middle: ~9; all ≥ 100 off the masonry's edges and the
  // openings, ≥ 50 off a piece's cut edge)
  const out = [], P = wholePieces(cutPiece(F, s, OFF.eps)), m = MM(100), lo = F.a0 + m, hi = F.a1 - m, M1 = MM(1000);
  const nearHole = (a, y, r) => F.holes.some((hh) => a > hh[0] - r && a < hh[2] + r && y > hh[1] - r && y < hh[3] + r);
  const ok = (a, y) => a >= lo - 1e-9 && a <= hi + 1e-9 && y >= F.y0 + m - 1e-9 && (F.topAt ? y <= F.topAt(a) - m : y <= F.y1 - m + 1e-9);   // (a gable: up to its slopes, not to the beam under it — no dowel was seen over that, 426)
  for (const q of P) {
    const w = q[2] - q[0], h = q[3] - q[1], my = (q[1] + q[3]) / 2, cx = (q[0] + q[2]) / 2, corner = F.ceil || F.topAt || (F.cn0 && cx <= F.a0 + M1) || (F.cn1 && cx >= F.a1 - M1);   // (a ceiling: as by a corner, ≥ 6 a m² — the realist)
    // (by a corner up to three across the middle: as many as keep it to 12 a m² with the joints' plates — 434)
    const nm = Math.max(1, Math.min(3, Math.floor(12.05 * w * h / MM(1000) ** 2 + 1e-6) - (h < MM(400) ? 1 : 2)));
    const mid = corner && w >= MM(600) ? Array.from({ length: nm }, (_, n) => [q[0] + w * (2 * n + 1) / (2 * nm), my]) : w < MM(600) && h > MM(550) ? [[cx, q[1] + h / 4], [cx, q[3] - h / 4]] : [[cx, my]];   // (a board on end on a wall's end: two on its axis, not one — 434)
    for (let [a, y] of mid) {
      if (a < lo) a = lo; if (a > hi) a = hi;
      if (a < q[0] + MM(50) || a > q[2] - MM(50) || !ok(a, y) || nearHole(a, y, 0)) continue;
      out.push([a, y]);
    }
    // (the joints on this piece's start: its other end is the next piece's start, or the masonry's end)
    if (h < MM(300) || q[0] < lo) continue;
    for (const y of h < MM(400) ? [q[1]] : [q[1], q[3]]) if (ok(q[0], y) && !nearHole(q[0], y, m)) out.push([q[0], y, 1]);   // (a low row: a plate on one end of the joint — 12 a m² at most, 434)
  }
  return out;
}
export function woolDowels(F, s) {
  const out = [], P = cutPiece(F, s, OFF.mw);
  for (const [da, dy] of [[250, 300], [750, 300]]) { const a = F.ru > 0 ? s[0] + MM(da) : s[2] - MM(da), y = s[1] + MM(dy); if (P.some((r) => inR(r, a, y))) out.push([a, y]); }
  return out;
}

// rec: { eps, glue, mesh, emb, pl: {variant: runs}, fl: { v, h }, pan }; live (the hand):
// { layer, slot | rect | cells, variant, dir, tool: { kind, a, y } }
// (a frame's face: where a column stands back from the plane, the first layer behind — the same pieces, from the concrete to the plane)
const deepAt = (F, a, y) => { for (const d of F.deep || []) if (a >= d[0] && a <= d[2] && y >= d[1] && y <= d[3]) return d[4]; return 0; };
const deepOf = (F, rects) => { const out = []; for (const d of F.deep || []) for (const r of rects) { const q = [Math.max(d[0], r[0]), Math.max(d[1], r[1]), Math.min(d[2], r[2]), Math.min(d[3], r[3])]; if (q[2] - q[0] > 1e-7 && q[3] - q[1] > 1e-7) out.push([q, d[4]]); } return out; };
export function buildFacade(F, rec, live, recG = null) {
  // (a wall plastered with no insulation (the owner: «наносить штукатурку без утеплителя»): the same coats on the masonry itself — their
  // plane the insulation's thickness nearer the wall)
  if (rec?.bare) F = bareFace(F);
  // (a recess's ceiling: built as the upright face it is in its own frame, the group turned onto the soffit)
  if (F.M) { const M = F.M, inner = buildFacade(Object.assign(Object.create(Object.getPrototypeOf(F)), F, { M: null }), rec, live, recG), outer = new THREE.Group();
    inner.matrixAutoUpdate = false; inner.matrix.copy(M); outer.add(inner); return outer; }
  const group = new THREE.Group();
  // (an area being laid: its pieces so far / to go, as if they were on)
  if (live?.with) rec = { ...rec, ...live.with };
  if (live?.extra?.length) rec = { ...rec, [live.layer]: [...(rec[live.layer] || []), ...live.extra] };
  if (live?.area) {
    const ga = new Geo(), r = live.area, o = (live.layer === 'eps' || live.layer === 'mw' ? OFF.eps : live.layer === 'vp' ? OFF.vent : OFF.pan) + MM(4);
    sheet(ga, F, [r], o, [1000, 1000]);
    const m = ga.mesh(mat('areaSel', () => new THREE.MeshBasicMaterial({ color: 0x35d06a, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide })));
    if (m) { m.userData.noPick = true; m.renderOrder = 6; group.add(m); }
  }
  const eps = [...(rec.eps || [])], mesh = [...(rec.mesh || [])], pan = [...(rec.pan || [])];
  const glue = new Set(cellsOf(rec.glue)), emb = new Set(cellsOf(rec.emb)), pl = {}, fl = { v: new Set(cellsOf(rec.fl?.v)), h: new Set(cellsOf(rec.fl?.h)) };
  for (const [k, runs] of Object.entries(rec.pl || {})) pl[k] = new Set(cellsOf(runs));
  let ghost = null;
  if (live) {
    if (live.layer === 'eps' && live.slot) ghost = { kind: 'eps', slot: live.slot, ok: live.ok };
    if (live.layer === 'pan' && live.slot) ghost = { kind: 'pan', slot: live.slot, ok: live.ok, key: live.key };
    if ((live.layer === 'mw' || live.layer === 'vp') && live.slot) ghost = { kind: live.layer, slot: live.slot, ok: live.ok, key: live.key };
    if (live.layer === 'mesh' && live.rect) mesh.push(live.rect);
    if (live.layer === 'mesh') for (const q of live.rolls || []) mesh.push(q.rect);
    const add = (set) => { for (const k of live.cells || []) set.add(k); };
    if (live.layer === 'glue') add(glue);
    if (live.layer === 'emb') add(emb);
    if (live.layer === 'pl') { for (const s of [...Object.values(pl), fl.v, fl.h]) for (const k of live.cells || []) s.delete(k); add(pl[live.variant] || (pl[live.variant] = new Set())); }
    if (live.layer === 'fl') { for (const k of live.cells || []) { fl.v.delete(k); fl.h.delete(k); } add(fl[live.dir || 'v']); }
  }
  // the insulation: the boards, the dowels (until the glue covers them)
  const ge = new Geo(), gx = new Geo(), gd = [];
  const come = live?.come || [], bare = rec.nd ?? Infinity, near = (a, y) => gdA.some(([p, r]) => Math.hypot(p - a, r - y) < MM(150)), gdA = [];   // (nd: the crew's boards from this one on — glued, their dowels not in yet; come: [slot, how far it is off the wall yet])
  for (const [s, d] of come) board(isXps(F, s) ? gx : ge, F, cutPiece(F, s, OFF.eps), d, OFF.eps + d, isXps(F, s) ? [FACADE.xpsL, FACADE.xpsW] : [FACADE.epsL, FACADE.epsW], tileAt(F, s));
  const cuts = eps.map((s) => cutPiece(F, s, OFF.eps)), met = cuts.flat();
  for (const [n, s] of eps.entries()) {
    const X = isXps(F, s);
    board(X ? gx : ge, F, cuts[n], 0, OFF.eps, X ? [FACADE.xpsL, FACADE.xpsW] : [FACADE.epsL, FACADE.epsW], tileAt(F, s), met);
    for (const [q, d] of deepOf(F, cutPiece(F, s, OFF.eps))) board(ge, F, [q], -d, 0, [FACADE.epsL, FACADE.epsW], F.ru > 0 ? [s[0] + MM(250), s[1] + MM(250)] : [s[2] - MM(250), s[1] + MM(250)]);   // (the first layer, its joints off the second's)
    if (n < bare || (live?.layer === 'dow' && n - bare < live.dow * (eps.length - bare))) for (const [a, y] of epsDowels(F, s)) {
      if (near(a, y)) continue; gdA.push([a, y]);   // (≥ 150 between the plates all over the face)
      if (glue.has(ck(Math.floor(a / CELL), Math.floor(y / CELL)))) continue;
      if (!rec._piece) gd.push(W(F, a, y, OFF.eps + MM(0.5)));   // (the plate flush with the board: 1 mm proud, the realist)
    }
  }
  const add = (m) => { if (m) group.add(m); return m; };
  add(ge.mesh(mat('eps', () => stdMat(epsTex()))));
  add(gx.mesh(mat('xps', () => stdMat(xpsTex()))));
  // a terrace's free edge: the drip flashing over the top of its insulation (380)
  if (F.flash?.length && eps.length && !rec._piece) flashing(group, F);
  if (F.shelf?.length && eps.length && !rec._piece) { const o0 = OFF.eps - F.under0 - MM(5), o1 = OFF.fin + MM(10), T = MM(1); flashing(group, F, F.shelf, [[o0, F.y1 + T + (o1 - o0) * 0.1], [o1, F.y1 + T], [o1, F.y1 + T - MM(20)], [o1 + MM(5), F.y1 + T - MM(23)]]); }
  // over a plinth standing out: the starter track (цокольный профиль) the first row of
  // boards stands in — its base under them, a lip up their face, a drip over the plinth
  // (the crew's: along the foot of a wall that stands over its foundation, put up before the first row — a gap at the doors; rec.sp)
  if (((F.ledge && eps.length) || rec.sp) && !rec._piece) {
    const alu = mat('track', () => new THREE.MeshStandardMaterial({ color: 0xc4c8cc, metalness: 0.8, roughness: 0.35, side: THREE.DoubleSide })), yaw = Math.atan2(-F.uz, F.ux), e2 = rec.sp ? ext(F, OFF.eps) : null;
    const runs = rec.sp ? F.holes.filter((h) => h[1] < F.y0 + MM(30)).reduce((q, h) => minus(q, [h[0], -1e9, h[2], 1e9]), [[Math.max(e2[0], rec.sp[0]), F.y0, Math.min(e2[2], rec.sp[1]), F.y0 + MM(30)]]) : [[F.a0, 0, F.a1, 0]];
    // (to the outer corner of the boards, mitred 45° — it stopped at the concrete's edge, the last 100 of the row over nothing: 434)
    const tg = new Geo(), nn = [F.sg * F.nx, 0, F.sg * F.nz], oL = OFF.eps + MM(3), sec = [[[0, 0], [oL, 0], [0, -1]], [[oL, 0], [oL, MM(30)], [1, 0]], [[oL, 0], [oL + MM(4), -MM(8)], [0.9, 0.4]]];
    for (const run of runs) { const m0 = F.cn0 && run[0] <= F.a0 + MM(1), m1 = F.cn1 && run[2] >= F.a1 - MM(1), x = (e, o) => (e ? (m1 ? F.a1 + o : run[2]) : (m0 ? F.a0 - o : run[0]));
      for (const [[oa, ya], [ob, yb], [no, ny]] of sec) tg.quad([W(F, x(0, oa), F.y0 + ya, oa), W(F, x(1, oa), F.y0 + ya, oa), W(F, x(1, ob), F.y0 + yb, ob), W(F, x(0, ob), F.y0 + yb, ob)], [[0, 0], [1, 0], [1, 1], [0, 1]], [nn[0] * no, ny, nn[2] * no]); }
    const tm = tg.mesh(alu); if (tm) { tm.userData.track = true; group.add(tm); }
  }
  // a recess's ceiling, plastered: the drip bead along its outer edge, 25 in from the front's finish, its nose 9 down (PVC with mesh)
  if (F.drip != null && !rec._piece && Object.values(pl).some((st) => st.size)) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(F.a1 - F.a0 - 2 * OFF.fin, MM(2), MM(9)), mat('drip', () => new THREE.MeshStandardMaterial({ color: 0xe8e5dd, roughness: 0.6 })));
    m.position.set(...W(F, (F.a0 + F.a1) / 2, F.drip, OFF.fin + MM(4.5))); m.rotation.y = Math.atan2(-F.uz, F.ux); group.add(m);
  }
  if (gd.length) {
    const dm = new THREE.InstancedMesh(dowelGeo(MM(1)), mat('dowel', () => new THREE.MeshStandardMaterial({ map: dowelTex().map, roughness: 0.55 })), gd.length);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(F.sg * F.nx, 0, F.sg * F.nz)), m4 = new THREE.Matrix4();
    gd.forEach((p, i) => dm.setMatrixAt(i, m4.compose(new THREE.Vector3(...p), q, new THREE.Vector3(1, 1, 1))));
    dm.castShadow = true; group.add(dm);
  }
  // the glue; the mesh rolled out on it (loose: off the wall, sagging); pressed in
  const gg = new Geo(); sheetD(gg, F, cellsCut(F, glue, OFF.glue), OFF.glue, COAT); add(gg.mesh(F.bareOf ? mat('glueB', () => stdMat(glueBareTex(), {}, 1)) : mat('glue', () => stdMat(glueTex(), {}, 1))));
  const embIn = new Set([...emb].filter((k) => glue.has(k)));
  const gl = new Geo(), under = epsOn(F, rec, recG);
  // (a bare wall — the masonry, a pier, a wall's end, a slab's edge, a room's side: the mesh lies wherever the glue is, each piece in its own
  // plane (.d) — not «only over the boards», which left it nowhere on a bare wall: the owner 2026-12-15 «сетка ложится на любую поверхность,
  // где есть клей»)
  const gPieces = F.bareOf && F.region?.length ? cellsCut(F, glue, OFF.glue) : null;
  // (the realist 405: laid on the fresh glue, not hung 3–8 mm off it all over: its top 80 mm caught by the spatula (0,6 mm off the glue),
  // below it lies on the trowel's ridges — touching them in places, the roll's memory a wave across it every ~400 mm, up to 10 mm off; in
  // rows 100 mm high, each row's cells run together into one strip (was a 100 × 100 quad each: ~43 thousand triangles on the owner's house),
  // the depth continuous from row to row)
  const sagAt = (r, y) => { const t = r[3] - y; if (t <= MM(80)) return MM(0.6); const s = 0.5 + 0.5 * Math.sin(2 * Math.PI * t / MM(400) + r[0] / MM(170)); return MM(Math.min(10, 0.6 + 12 * s * s)); };
  const looseIn = (r, q, d, keep0) => {
    const keep = F.topAt ? (a, y) => y < F.topAt(a) && (!keep0 || keep0(a, y)) : keep0;   // (a gable: under its slopes)
    const st = MM(100), n = [F.sg * F.nx, 0, F.sg * F.nz], uv = (a, y) => [F.ru * (a - r[0]) / MM(500), (y - r[1]) / MM(500)];
    for (let y = q[1]; y < q[3] - 1e-7; y += st) {
      const y1 = Math.min(y + st, q[3]), o0 = OFF.glue + sagAt(r, y) + d, o1 = OFF.glue + sagAt(r, y1) + d;
      let run = null;
      const flush = () => { if (!run) return; const [a0, a1] = run; geo4(a0, a1); run = null; };
      const geo4 = (a0, a1) => gl.quad([W(F, a0, y, o0), W(F, a1, y, o0), W(F, a1, y1, o1), W(F, a0, y1, o1)], [uv(a0, y), uv(a1, y), uv(a1, y1), uv(a0, y1)], n);
      for (let a = q[0]; a < q[2] - 1e-7; a += st) {
        const c = [a, y, Math.min(a + st, q[2]), y1], [mi, mj] = [Math.floor((c[0] + c[2]) / 2 / CELL), Math.floor((c[1] + c[3]) / 2 / CELL)];
        // (the edge cells: pressed in with their neighbours — no orange strip at a finished edge)
        let ok = true; for (let di = -1; di <= 1 && ok; di++) for (let dj = -1; dj <= 1 && ok; dj++) ok = !embIn.has(ck(mi + di, mj + dj));
        if (ok && keep) ok = keep((c[0] + c[2]) / 2, (c[1] + c[3]) / 2);
        if (ok) { if (run) run[1] = c[2]; else run = [c[0], c[2]]; } else flush();
      }
      flush();
    }
  };
  // (a bare wall — the masonry, a pier, a wall's end, a slab's edge, a room's side: the mesh lies wherever the glue is, each piece in its own
  // plane (.d) — not «only over the boards», which left it nowhere on a bare wall: the owner 2026-12-15 «сетка ложится на любую поверхность,
  // где есть клей»)
  if (gPieces) for (const r of mesh) for (const g of gPieces) {
    const q = [Math.max(r[0], g[0]), Math.max(r[1], g[1]), Math.min(r[2], g[2]), Math.min(r[3], g[3])];
    if (q[2] - q[0] > 1e-7 && q[3] - q[1] > 1e-7) looseIn(r, q, g.d || 0, null);
  }
  // (over the boards only: at a corner a board may stop flush, the mesh does not hang on in the air)
  if (!gPieces) for (const r of mesh) for (const q of cutPiece(F, r, OFF.loose)) looseIn(r, q, 0, (ca, cy) => under.some((u) => inR(u, ca, cy)));
  // (cut out, not blended: a blended sheet is sorted with the coats round it and drops out at some angles)
  add(gl.mesh(mat('loose', () => { const m = new THREE.MeshStandardMaterial({ map: looseMeshTex().map, alphaHash: true, roughness: 0.55, side: THREE.DoubleSide });   /* (hashed: far off the mesh is ~40 % strands over the glue, not a solid orange cloth — the realist 405) */ m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -4; return m; })));
  const meshCells = new Set([...embIn].filter((k) => { const [i, j] = cij(k), a = (i + 0.5) * CELL, y = (j + 0.5) * CELL; return mesh.some((r) => inR(r, a, y)); }));
  const gm = new Geo(); sheetD(gm, F, cellsCut(F, meshCells, OFF.emb), OFF.emb, COAT); add(gm.mesh(mat('emb', () => stdMat(meshTex(), {}, 2))));
  // the plaster: wet (smooth, the colour) → floated (its texture, the way the float went)
  // (a recess's ceiling: lit by the ground's warm bounce only — its white a shade cooler, read white not khaki, the realist 380)
  const cK = F.ceil ? 'C' : '', cX = F.ceil ? { color: new THREE.Color(1.12, 1.24, 1.62) } : {};
  for (const [variant, set] of Object.entries(pl)) {
    const [tex, col] = variant.split(':');
    const wet = new Set([...set].filter((k) => !fl.v.has(k) && !fl.h.has(k)));
    const gw = new Geo(); sheetD(gw, F, cellsCut(F, wet, OFF.wet), OFF.wet, COAT); add(gw.mesh(mat('wet' + col + cK, () => stdMat(wetTex(col), cX, 3))));
    for (const dir of ['v', 'h']) {
      const done = new Set([...set].filter((k) => fl[dir].has(k)));
      const gf = new Geo(); sheetD(gf, F, cellsCut(F, done, OFF.fin), OFF.fin, [500, 500], [0, 0], dir === 'h'); add(gf.mesh(mat('fin' + variant + cK, () => stdMat(plasterTex(tex, col), cX, 3))));
    }
  }
  // the panels
  const byKey = {};
  for (const p of pan) (byKey[p[4]] || (byKey[p[4]] = [])).push(p);
  if (ghost?.kind === 'pan' && ghost.ok) (byKey[ghost.key] || (byKey[ghost.key] = [])).push([...ghost.slot, ghost.key]);
  for (const [key, ps] of Object.entries(byKey)) {
    const gp = new Geo();
    const vent = VENT(key), md = panelMod(key);
    for (const p of ps) board(gp, F, cutPiece(F, p, OFF.pan).map((r) => [r[0] + MM(1), r[1] + MM(1), r[2] - MM(1), r[3] - MM(1)]), OFF.eps, OFF.pan, vent ? md : [1000, 1000], vent ? (F.ru > 0 ? [p[0], p[1]] : [p[2], p[1]]) : [0, 0]);
    add(gp.mesh(mat('pan' + key, () => stdMat(panelTex(key)))));
  }
  // ---- the ventilated facade ----
  const n3 = new THREE.Vector3(F.sg * F.nx, 0, F.sg * F.nz), u3 = new THREE.Vector3(F.ux * F.sg, 0, F.uz * F.sg), up3 = new THREE.Vector3(0, 1, 0), m4 = new THREE.Matrix4();
  const at = (a, y, off) => m4.makeBasis(u3, up3, n3).setPosition(...W(F, a, y, off));
  const alu = mat('alu', () => new THREE.MeshStandardMaterial({ color: 0xc7ccd1, metalness: 0.75, roughness: 0.38 }));
  // the brackets: an L of 2 mm aluminium (its foot dowelled to the wall on a paronite pad), the arm out to the rail
  const br = [...(rec.br || []), ...(live?.layer === 'br' ? live.pts || [] : [])];
  if (br.length) {
    const G2 = bracketGeo(), dk = mat('brDark', () => new THREE.MeshStandardMaterial({ color: 0x222325, roughness: 0.7, metalness: 0.2 }));
    for (const [geo, m] of [[G2.alu, alu], [G2.dark, dk]]) {
      const im = new THREE.InstancedMesh(geo, m, br.length);
      br.forEach(([a, y], i) => im.setMatrixAt(i, at(a, y, -deepAt(F, a, y))));
      im.castShadow = true; group.add(im);
    }
    // (on a column back from the plane: the bracket's foot on the column's concrete, an extension of the arm's section (2,5 × 60) riveted beside
    // it, side by side, out to the rail — the arm 100 longer in effect, the realist)
    const ext2 = br.map(([a, y]) => [a, y, deepAt(F, a, y)]).filter((q) => q[2] > 0);
    if (ext2.length) { const gx = new Geo(); for (const [a, y, d] of ext2) { boxUV(gx, F, a + MM(-7.25), a + MM(-4.75), -d + MM(110), MM(150), y - MM(30), y + MM(30), [0, 0, 1, 1]); for (const z of [-d + MM(125), -d + MM(140)]) for (const dy of [-12, 12]) boxUV(gx, F, a + MM(-8.5), a + MM(-3.5), z - MM(3), z + MM(3), y + MM(dy - 3), y + MM(dy + 3), [0, 0, 1, 1]); } add(gx.mesh(alu)); }
  }
  // the mineral wool slabs (slit round the brackets — they come through), two plate dowels each
  const mw = [...(rec.mw || [])], gw = new Geo(), wd = [];
  if (ghost?.kind === 'mw' && ghost.ok) mw.push(ghost.slot);
  for (const s of mw) {
    board(gw, F, cutPiece(F, s, OFF.mw), 0, OFF.mw, [VENT_SUB.mwL, VENT_SUB.mwW], F.ru > 0 ? [s[0], s[1]] : [s[2], s[1]]);
    for (const [q, d] of deepOf(F, cutPiece(F, s, OFF.mw))) board(gw, F, [q], -d, 0, [VENT_SUB.mwL, VENT_SUB.mwW], F.ru > 0 ? [s[0] + MM(250), s[1] + MM(250)] : [s[2] - MM(250), s[1] + MM(250)]);
    if (!rec._piece) for (const [a, y] of woolDowels(F, s)) wd.push(W(F, a, y, OFF.mw + MM(2)));
  }
  add(gw.mesh(mat('wool', () => stdMat(woolTex()))));
  if (wd.length) {
    const dm = new THREE.InstancedMesh(new THREE.CylinderGeometry(MM(45), MM(45), MM(3), 16), mat('plateDowel', () => new THREE.MeshStandardMaterial({ color: '#d9d9d4', roughness: 0.5 })), wd.length);
    const q = new THREE.Quaternion().setFromUnitVectors(up3, n3);
    wd.forEach((p, i) => dm.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(...p), q, new THREE.Vector3(1, 1, 1))));
    dm.castShadow = true; group.add(dm);
  }
  // the membrane: strips over the wool, taut, translucent
  const mb = [...(rec.mb || []), ...(live?.layer === 'mb' && live.rect ? [live.rect] : [])], gm2 = new Geo();
  for (const r of mb) sheet(gm2, F, cutPiece(F, r, OFF.mb), OFF.mb + MM(0.5 * (mb.indexOf(r) % 2)), [1500, 1500], [r[0], r[1]]);
  add(gm2.mesh(mat('membrane', () => { const t = membraneTex(); const m = new THREE.MeshStandardMaterial({ map: t.map, roughness: t.roughness, transparent: true, depthWrite: true, side: THREE.DoubleSide }); m.polygonOffset = true; m.polygonOffsetFactor = -1; return m; })));
  // the rails: a T (100 face × 2, the web 45 deep back to the brackets) along their runs
  const rl = [...(rec.rl || []), ...(live?.layer === 'rl' && live.rail ? [live.rail] : [])], gr = new Geo();
  for (const [a, y0, y1] of rl) { boxUV(gr, F, a - MM(1), a + MM(1), OFF.rl - MM(20), OFF.vent0, y0, y1, [0, 0, 1, 1]); boxUV(gr, F, a - MM(40), a + MM(40), OFF.vent0 - MM(2), OFF.vent0, y0, y1, [0, 0, 1, 1]); }
  add(gr.mesh(alu));
  // the panels on the rails, each its own piece of the pattern
  const vp = [...(rec.vp || [])];
  if (ghost?.kind === 'vp' && ghost.ok) vp.push([...ghost.slot, ghost.key]);
  const byV = {};
  for (const p of vp) (byV[p[4]] || (byV[p[4]] = [])).push(p);
  for (const [key, ps] of Object.entries(byV)) {
    const gp = new Geo(), md = panelMod(key);
    for (const p of ps) board(gp, F, cutPiece(F, p, OFF.vent).map((r) => [r[0] + MM(1), r[1] + MM(1), r[2] - MM(1), r[3] - MM(1)]), OFF.vent0, OFF.vent, md, F.ru > 0 ? [p[0], p[1]] : [p[2], p[1]]);
    add(gp.mesh(mat('pan' + key, () => stdMat(panelTex(key)))));
  }
  // the openings framed where the panels come up to them: the jambs and the head lined with
  // steel sheet in the panels' colour from the wall's face out to the panels' face, the sill
  // a flashing (отлив) standing 40 mm proud with a drip
  if (vp.length) for (const h of F.holes) {
    if (!h[4]) continue;
    const near = vp.find((p) => p[0] < h[2] + MM(150) && p[2] > h[0] - MM(150) && p[1] < h[3] + MM(150) && p[3] > h[1] - MM(150));
    if (!near) continue;
    const cols = PANELS[near[4]][2], gf = new Geo(), t = MM(1.2), R0 = [0.5, 0.5, 0.5, 0.5];
    // (1 mm into the opening: over the cut edges of the wool and the membrane)
    const rv = F.rev ?? REVEAL, sd = h[5] || { lo: true, hi: true };
    // (a frame's opening from the floor: the wool's top under the glass closed by a sheet of the panels' colour, flush with them — from
    // the frame's support (its top 10 under the frame) out to the panels' face and down it; not a projecting sill — the owner: no sills)
    if (F.frame && h[1] <= F.y0 + MM(5)) { const ca0 = h[0] < F.a0 ? F.a0 - (F.wrap0 ? OFF.vent : 0) : h[0], ca1 = h[2] > F.a1 ? F.a1 + (F.wrap1 ? OFF.vent : 0) : h[2];
      boxUV(gf, F, ca0, ca1, -rv, OFF.vent, h[1] + MM(48), h[1] + MM(50), R0); boxUV(gf, F, ca0, ca1, OFF.vent - MM(1.5), OFF.vent, h[1] - MM(30), h[1] + MM(50), R0); }
    if (sd.lo) boxUV(gf, F, h[0] + MM(1), h[0] + MM(1) + t, -rv, OFF.vent, h[1], h[3] - MM(1), R0);
    if (sd.hi) boxUV(gf, F, h[2] - MM(1) - t, h[2] - MM(1), -rv, OFF.vent, h[1], h[3] - MM(1), R0);
    if (!F.topAt || h[3] < F.topAt((h[0] + h[2]) / 2) - MM(30)) boxUV(gf, F, h[0] + MM(1), h[2] - MM(1), -rv, OFF.vent, h[3] - MM(1) - t, h[3] - MM(1), R0);
    const ys = h[1];
    if (ys > F.y0 + MM(50)) { boxUV(gf, F, h[0] - MM(20), h[2] + MM(20), -REVEAL, OFF.vent + MM(40), ys, ys + t * 1.5, R0); boxUV(gf, F, h[0] - MM(20), h[2] + MM(20), OFF.vent + MM(38), OFF.vent + MM(40), ys - MM(25), ys, R0); }
    group.add(revMesh(gf, F, mat('reveal' + near[4], () => new THREE.MeshStandardMaterial({ color: cols[0], metalness: 0.35, roughness: 0.5 })), rv, OFF.vent));
  }
  // a free end of the face (no corner: by a porch's opening, a pier): the panels' end closed with an
  // end trim from the wall's face out to the panels' face — the wool and the membrane not left showing
  // (and at a corner where the other wall is not a ventilated one — plastered, or bare yet: a corner
  // profile over the end of the panels, the rails, the wool)
  if (vp.length) for (const e of [0, 1]) {
    const cn = e ? F.cn1 : F.cn0;
    if (cn && (!recG || recG(cn.G)?.vp?.length)) continue;
    const near = vp.filter((p) => (e ? p[2] >= (e ? F.a1 : F.a0) - MM(5) : p[0] <= F.a0 + MM(5))).flatMap((p) => cutPiece(F, p, OFF.vent).map((r) => [...r, p[4]]));
    if (!near.length) continue;
    const aEnd = e ? Math.max(...near.map((r) => r[2])) : Math.min(...near.map((r) => r[0])), mine = near.map((r) => [r[0], r[1], r[2], r[3], r[4]]);
    const cols = PANELS[mine[0][4]][2], gf = new Geo(), t = MM(1.2), R0 = [0.5, 0.5, 0.5, 0.5], y0 = Math.min(...mine.map((p) => p[1])), y1 = Math.min(F.y1, Math.max(...mine.map((p) => p[3])));
    boxUV(gf, F, e ? aEnd : aEnd - t, e ? aEnd + t : aEnd, MM(2), OFF.vent + MM(1), y0, y1, R0);
    boxUV(gf, F, e ? aEnd - MM(20) : aEnd, e ? aEnd + t : aEnd + MM(20), OFF.vent, OFF.vent + MM(1.5), y0, y1, R0);
    group.add(gf.mesh(mat('reveal' + mine[0][4], () => new THREE.MeshStandardMaterial({ color: cols[0], metalness: 0.35, roughness: 0.5 }))));
  }
  // the windows of a wet facade framed once it is finished round them: the reveals (откосы) — the jambs
  // and the head — plastered from the wall's face out to the finish (in its colour and texture), or
  // lined with the panel's stone; the sill a steel flashing (отлив) 40 mm proud of the finish, a drip
  for (const h of F.holes) {
    if (!h[4]) continue;
    const ring = (k) => { const [i, j] = cij(k), a = (i + 0.5) * CELL, y = (j + 0.5) * CELL; return a > h[0] - MM(250) && a < h[2] + MM(250) && y > h[1] - MM(250) && y < h[3] + MM(250) && !inR(h, a, y); };
    let m = null, o1 = OFF.fin;
    for (const [variant, set] of Object.entries(pl)) { const [tex, col] = variant.split(':'); if ([...set].some((k) => (fl.v.has(k) || fl.h.has(k)) && ring(k))) { m = mat('fin' + variant, () => stdMat(plasterTex(tex, col), {}, 3)); break; } }
    if (!m) { const p = pan.find((q) => q[0] < h[2] + MM(150) && q[2] > h[0] - MM(150) && q[1] < h[3] + MM(150) && q[3] > h[1] - MM(150)); if (p) { m = mat('pan' + p[4], () => stdMat(panelTex(p[4]))); o1 = OFF.pan; } }
    // (the crew's walls — rec.hd: the head has its 30 mm board as the jambs have, glued with them, coated with the wall; the sill flashing goes
    // on after the boards, before the base coat — not last of all, over the finished plaster: the realist, 426)
    const over = (set) => [...Array(5)].filter((_, q) => set.has(ck(Math.floor((h[0] + (h[2] - h[0]) * (q + 0.5) / 5) / CELL), Math.floor((h[3] + MM(40)) / CELL)))).length > 2, hd = rec.hd && !F.frame && eps.some((q) => q[1] < h[3] + MM(60) && q[3] > h[3] + MM(20) && q[0] < h[2] && q[2] > h[0]), H30 = MM(30), rvH = (F.rev ?? REVEAL) - MM(4);
    if (hd && !m) {
      const gh = new Geo(), q = [h[0], h[3] - H30, h[2], h[3]];
      board(gh, F, [q], -rvH, OFF.eps, [FACADE.epsL, FACADE.epsW], [h[0], h[3]]); add(gh.mesh(mat('eps', () => stdMat(epsTex()))));
      const ct = Object.entries(pl).find(([, set]) => over(set)), lay = ct ? mat('wet' + ct[0].split(':')[1] + cK, () => stdMat(wetTex(ct[0].split(':')[1]), cX, 3)) : over(meshCells) ? mat('emb', () => stdMat(meshTex(), {}, 2)) : over(glue) ? mat('glue', () => stdMat(glueTex(), {}, 1)) : null;
      if (lay) { const gc = new Geo(); revBox(gc, F, h[0], h[2], -rvH, OFF.glue, h[3] - H30 - MM(3), h[3], 'head', MM(COAT[0]));
        // (and the jambs with the wall: the ends of its boards by the frame were left bare under a coated wall)
        const sd = h[5] || { lo: true, hi: true }, y1 = h[3] - H30, jt = MM(33);
        if (sd.lo && h.rv0) revBox(gc, F, h[0], h[0] + jt, -rvH, OFF.glue, h[1], y1, 'lo', MM(COAT[0]));
        if (sd.hi && h.rv1) revBox(gc, F, h[2] - jt, h[2], -rvH, OFF.glue, h[1], y1, 'hi', MM(COAT[0]));
        add(revMesh(gc, F, lay, rvH, OFF.glue)); }
    }
    if (h[1] > F.y0 + MM(50) && (m || (rec.hd && !F.frame && eps.some((q) => q[1] < h[1] && q[3] > h[1] - MM(60) && q[0] < h[2] && q[2] > h[0])))) {
      // (falling 5° out from the frame to 40 past the finish, a drip 25 down its edge, its ends turned up the jambs under the plaster)
      const gs = new Geo(), oE = o1 + MM(40), yo = h[1] + MM(2), yi = yo + (REVEAL + oE) * Math.tan(5 * Math.PI / 180), sl = MM(25), R1 = [0.5, 0.5, 0.5, 0.5];
      slopeUV(gs, F, h[0] - sl, h[2] + sl, -REVEAL, oE, h[1], yi, yo, MM(1000));
      boxUV(gs, F, h[0] - sl, h[2] + sl, oE - MM(2), oE, h[1] - MM(25), h[1], R1);
      for (const a of [h[0] - sl, h[2] + sl - MM(2)]) boxUV(gs, F, a, a + MM(2), -REVEAL, oE, h[1], yi + MM(6), R1);   // (the end caps up the jambs)
      group.add(gs.mesh(mat('sillFlash', () => new THREE.MeshStandardMaterial({ color: 0x3b3e42, metalness: 0.45, roughness: 0.45 }))));
    }
    if (!m) continue;
    const gr = new Geo(), t = F.revT ?? MM(15), rv = F.rev ?? REVEAL, sd = h[5] || { lo: true, hi: true }, tile = MM(500);
    // (at an open corner the opening runs out past the face's end: its head and sill stop at the face's end — on past it by the coats
    // only on the face that wraps the corner; the other's stop at its end — no strips in the air, no double thickness)
    const ca0 = h[0] < F.a0 ? F.a0 - (F.wrap0 ? o1 : 0) : h[0], ca1 = h[2] > F.a1 ? F.a1 + (F.wrap1 ? o1 : 0) : h[2], tH = Math.max(F.revH ?? t, hd ? H30 + OFF.fin - OFF.eps + MM(1) : 0);
    // (the wall's boards run on 30 into the opening over the reveal's board (rv0 / rv1): the jamb's coat over both — under them it was not seen,
    // the boards' edges stayed bare round every window — 426)
    const tj = (rv2) => (rv2 && m && o1 === OFF.fin ? Math.max(t, MM(30) + OFF.fin - OFF.eps + MM(1)) : t);
    // (only the sides that are seen, each by its own mm (the realist: a box's one range pressed 220 mm of the bark into 30; and the head's hidden
    // upper side showed through the plaster's edge as a white line over every window — 426))
    if (sd.lo) revBox(gr, F, h[0], h[0] + tj(h.rv0), -rv, o1, h[1], h[3], 'lo', tile);
    if (sd.hi) revBox(gr, F, h[2] - tj(h.rv1), h[2], -rv, o1, h[1], h[3], 'hi', tile);
    if (!F.topAt || h[3] < F.topAt((h[0] + h[2]) / 2) - MM(30)) revBox(gr, F, ca0, ca1, -rv, o1, h[3] - tH, h[3], 'head', tile);
    // (a frame's opening from the floor: the sill reveal — the facade on under the frame's support, its top 10 under the frame (+50), falling
    // 7° out to the face, a PVC drip profile on its edge; the realist: no bare shelf, no black support showing)
    if (F.frame && h[1] <= F.y0 + MM(5)) {
      const yIn = h[1] + MM(50), yOut = yIn - (rv + o1) * Math.tan(7 * Math.PI / 180), gs = gr;
      slopeUV(gs, F, ca0, ca1, -rv, o1, h[1], yIn, yOut, tile);
      boxUV(gr, F, ca0, ca1, o1, o1 + MM(3), yOut - MM(12), yOut, [0, 0, (ca1 - ca0) / tile, 0.02]);
    }
    group.add(revMesh(gr, F, m, rv, o1));
  }
  // (a frame's top face with nothing on its slab yet: the coat turned over the insulation's top and 50 onto the slab — the realist)
  if (F.capTop && !F.flash?.length) {   // (a flashing over it: that closes the top — the coat's turn stood out through it, 434)
    const v = Object.entries(pl).find(([, set]) => set.size);
    if (v) { const [tex, col] = v[0].split(':'), e = ext(F, OFF.fin), gc = new Geo(), tile = MM(500); capBox(gc, F, e[0], e[2], -MM(50), OFF.fin, F.y1, F.y1 + MM(4), tile); group.add(gc.mesh(mat('cap' + v[0], () => { const m = stdMat(plasterTex(tex, col), {}, 3); m.normalScale = new THREE.Vector2(0.3, 0.3); return m; }))); }   // (from above: the float's grooves 15–30 darker, not black — the relief softer) }
  }
  // its corners: an angle over the panels' ends where both faces are clad
  for (const e of [0, 1]) {
    const cn = e ? F.cn1 : F.cn0;
    if (!cn || (e ? F.wrap1 : F.wrap0) || !recG || !vp.length) continue;
    const gp = recG(cn.G)?.vp || [];
    if (!gp.length) continue;
    const aEnd = e ? F.a1 : F.a0, mine = vp.filter((p) => (e ? p[2] >= aEnd - MM(5) : p[0] <= aEnd + MM(5)));
    const theirs = gp.filter((p) => p[0] <= cn.aF + OFF.vent + MM(5) && p[2] >= cn.aF - OFF.vent - MM(5));
    const top = F.topAt ? F.topAt(aEnd) : Infinity;
    for (const [y0, y1, key] of overlapY(mine, theirs)) if (Math.min(y1, top) - y0 > MM(40)) ventCorner(group, F, e, aEnd, y0, Math.min(y1, top), key);
  }
  // the corners: built by the face that stops at one (the other runs on round it), where both
  // are clad with panels at the same heights
  for (const e of [0, 1]) {
    const cn = e ? F.cn1 : F.cn0;
    if (!cn || (e ? F.wrap1 : F.wrap0) || !recG || !pan.length) continue;
    const rg = recG(cn.G), gp = rg?.pan || [];
    if (!gp.length) continue;
    const aEnd = e ? F.a1 : F.a0, mine = pan.filter((p) => (e ? p[2] >= aEnd - MM(5) : p[0] <= aEnd + MM(5)));
    const theirs = gp.filter((p) => p[0] <= cn.aF + OFF.pan + MM(5) && p[2] >= cn.aF - OFF.pan - MM(5));
    const top = F.topAt ? F.topAt(aEnd) : Infinity;
    for (const [y0, y1, key] of overlapY(mine, theirs)) if (Math.min(y1, top) - y0 > MM(40)) cornerPieces(group, F, e, aEnd, y0, Math.min(y1, top), key);
  }
  // the board in the hand: where it goes (green / red)
  if (ghost?.kind === 'eps' || (['pan', 'mw', 'vp'].includes(ghost?.kind) && !ghost.ok)) {
    const gh = new Geo(), o0 = ghost.kind === 'eps' || ghost.kind === 'mw' ? 0 : ghost.kind === 'vp' ? OFF.vent0 : OFF.eps, o1 = ghost.kind === 'eps' || ghost.kind === 'mw' ? OFF.eps : ghost.kind === 'vp' ? OFF.vent : OFF.pan;
    board(gh, F, cutPiece(F, ghost.slot, o1), o0 + MM(1), o1 + MM(1), [FACADE.epsL, FACADE.epsW], F.ru > 0 ? [ghost.slot[0], ghost.slot[1]] : [ghost.slot[2], ghost.slot[1]]);
    const m = gh.mesh(ghost.ok && ghost.kind === 'eps' ? mat('epsGhost2', () => stdMat(epsTex(), { emissive: 0x2fbf4f, emissiveIntensity: 0.6, transparent: true, opacity: 0.8 })) : mat('ghostRed', () => new THREE.MeshBasicMaterial({ color: 0xd04040, transparent: true, opacity: 0.5, depthWrite: false })));
    if (m) { m.castShadow = false; m.userData.noPick = true; group.add(m); }
  }
  // the tool in the hand: the spatula, the float, the roll
  if (live?.tool) group.add(toolMesh(F, live));
  // (a jamb that is a face of its own — its boards, its glue, its coats: in the opening of the wall F.revOf)
  if (F.isRev && F.revOf) for (const h of group.children) if (h.isMesh && !h.isInstancedMesh && h.material.isMeshStandardMaterial && h.material.map && !h.material.transparent && !h.userData.noPick && h.material.name !== 'reveal') revLit(h, F.revOf, REVEAL, OFF.fin);
  for (const q of live?.rolls || []) group.add(toolMesh(F, { ...live, ...q, tool: { kind: 'roll' } }));
  return group;
}

// the heights where both faces have panels at the corner: [y0, y1, the key of this face's]
function overlapY(mine, theirs) {
  const out = [];
  for (const p of mine) for (const q of theirs) { const y0 = Math.max(p[1], q[1]), y1 = Math.min(p[3], q[3]); if (y1 - y0 > MM(5)) out.push([y0, y1, p[4]]); }
  out.sort((a, b) => a[0] - b[0]);
  const m = [];
  for (const r of out) { const l = m[m.length - 1]; if (l && r[0] <= l[1] + MM(2) && r[2] === l[2]) l[1] = Math.max(l[1], r[1]); else m.push([...r]); }
  return m;
}
// a box on the face: along it a0…a1, off it o0…o1, up y0…y1; every side shows the uv rect
// [u0, v0, u1, v1] (rot: the grain up)
// a block from y0 up to its top falling from yIn at o0 to yOut at o1 (a sill reveal), uv in tiles of `tile`
function slopeUV(geo, F, a0, a1, o0, o1, y0, yIn, yOut, tile) {
  const P = (a, y, o) => W(F, a, y, o), n = [F.sg * F.nx, 0, F.sg * F.nz], u = [F.ux, 0, F.uz], neg = (v) => v.map((x) => -x), L = (a1 - a0) / tile, D = (o1 - o0) / tile;
  geo.quad([P(a0, yIn, o0), P(a1, yIn, o0), P(a1, yOut, o1), P(a0, yOut, o1)], [[0, 0], [L, 0], [L, D], [0, D]], [0, 1, 0]);
  geo.quad([P(a0, y0, o1), P(a1, y0, o1), P(a1, yOut, o1), P(a0, yOut, o1)], [[0, 0], [L, 0], [L, (yOut - y0) / tile], [0, (yOut - y0) / tile]], n);
  geo.quad([P(a1, y0, o0), P(a0, y0, o0), P(a0, yIn, o0), P(a1, yIn, o0)], [[0, 0], [L, 0], [L, (yIn - y0) / tile], [0, (yIn - y0) / tile]], neg(n));
  for (const [a, nn] of [[a0, neg(u)], [a1, u]]) geo.quad([P(a, y0, o0), P(a, y0, o1), P(a, yOut, o1), P(a, yIn, o0)], [[0, 0], [D, 0], [D, (yOut - y0) / tile], [0, (yIn - y0) / tile]], nn);
}
// a plaster cap over a face's top: each side its own uv in mm / the tile (a box's one range stretched the 4 mm sides 80 times — black
// hatching, the realist 380)
function capBox(geo, F, a0, a1, o0, o1, y0, y1, tile) {
  const n = [F.sg * F.nx, 0, F.sg * F.nz], u = [F.ux, 0, F.uz], neg = (v) => v.map((x) => -x), P = (a, y, o) => W(F, a, y, o);
  const A = (a) => a / tile, O = (o) => o / tile, Y = (y) => y / tile;
  geo.quad([P(a0, y1, o1), P(a1, y1, o1), P(a1, y1, o0), P(a0, y1, o0)], [[A(a0), O(o1)], [A(a1), O(o1)], [A(a1), O(o0)], [A(a0), O(o0)]], [0, 1, 0]);
  geo.quad([P(a0, y0, o1), P(a1, y0, o1), P(a1, y1, o1), P(a0, y1, o1)], [[A(a0), Y(y0)], [A(a1), Y(y0)], [A(a1), Y(y1)], [A(a0), Y(y1)]], n);
  geo.quad([P(a1, y0, o1), P(a1, y0, o0), P(a1, y1, o0), P(a1, y1, o1)], [[O(o1), Y(y0)], [O(o0), Y(y0)], [O(o0), Y(y1)], [O(o1), Y(y1)]], u);
  geo.quad([P(a0, y0, o0), P(a0, y0, o1), P(a0, y1, o1), P(a0, y1, o0)], [[O(o0), Y(y0)], [O(o1), Y(y0)], [O(o1), Y(y1)], [O(o0), Y(y1)]], neg(u));
}
// a reveal's coat: its front in the wall's plane and its face into the opening ('lo' / 'hi' — the jambs, 'head'), uv in mm / the tile, going on
// from the wall's own (a, y)
function revBox(geo, F, a0, a1, o0, o1, y0, y1, side, tile) {
  const n = [F.sg * F.nx, 0, F.sg * F.nz], u = [F.ux, 0, F.uz], P = (a, y, o) => W(F, a, y, o), A = (a) => F.ru * a / tile, Y = (y) => y / tile, O = (o) => o / tile;
  geo.quad([P(a0, y0, o1), P(a1, y0, o1), P(a1, y1, o1), P(a0, y1, o1)], [[A(a0), Y(y0)], [A(a1), Y(y0)], [A(a1), Y(y1)], [A(a0), Y(y1)]], n);
  if (side === 'head') geo.quad([P(a0, y0, o0), P(a1, y0, o0), P(a1, y0, o1), P(a0, y0, o1)], [[A(a0), O(o0)], [A(a1), O(o0)], [A(a1), O(o1)], [A(a0), O(o1)]], [0, -1, 0]);
  else { const a = side === 'lo' ? a1 : a0; geo.quad([P(a, y0, o0), P(a, y0, o1), P(a, y1, o1), P(a, y1, o0)], [[O(o0), Y(y0)], [O(o1), Y(y0)], [O(o1), Y(y1)], [O(o0), Y(y1)]], side === 'lo' ? u : u.map((x) => -x)); }
}
function boxUV(geo, F, a0, a1, o0, o1, y0, y1, R, rot = false) {
  const [A0, A1] = [Math.min(a0, a1), Math.max(a0, a1)], [O0, O1] = [Math.min(o0, o1), Math.max(o0, o1)];
  const U = rot ? [[R[0], R[1]], [R[0], R[3]], [R[2], R[3]], [R[2], R[1]]] : [[R[0], R[1]], [R[2], R[1]], [R[2], R[3]], [R[0], R[3]]];
  const n = [F.sg * F.nx, 0, F.sg * F.nz], u = [F.ux, 0, F.uz], neg = (v) => v.map((x) => -x), P = (a, y, o) => W(F, a, y, o);
  geo.quad([P(A0, y0, O1), P(A1, y0, O1), P(A1, y1, O1), P(A0, y1, O1)], U, n);
  geo.quad([P(A1, y0, O0), P(A0, y0, O0), P(A0, y1, O0), P(A1, y1, O0)], U, neg(n));
  geo.quad([P(A1, y0, O1), P(A1, y0, O0), P(A1, y1, O0), P(A1, y1, O1)], U, u);
  geo.quad([P(A0, y0, O0), P(A0, y0, O1), P(A0, y1, O1), P(A0, y1, O0)], U, neg(u));
  geo.quad([P(A0, y1, O1), P(A1, y1, O1), P(A1, y1, O0), P(A0, y1, O0)], U, [0, 1, 0]);
  geo.quad([P(A0, y0, O0), P(A1, y0, O0), P(A1, y0, O1), P(A0, y0, O1)], U, [0, -1, 0]);
}
// the corner pieces at the end e of F (aEnd: the plane of the other face's masonry), y0…y1:
//   clinker – corner tiles (Г-shaped, 240 and 115 legs, swapped course by course), on the
//             courses of the panels' bricks;
//   stone   – quoins: dressed blocks 240 high, 400 / 200 legs in turn, standing out 12 mm;
//   planken – a corner trim of two boards 120 × 22 over the ends of the boards.
function cornerPieces(group, F, e, aEnd, y0, y1, key) {
  const [, kind, cols] = PANELS[key] || PANELS['clinker:red'], s = e ? 1 : -1, ac = aEnd + s * OFF.pan, R = MM(1), geo = new Geo();
  // (F's leg: on F's face back from the corner; G's leg: on G's face, back along it)
  if (kind === 'brick') {
    const n = 512, sc = 0.512, L = 250 * sc, H = 81 * sc, hh = 71 * sc;
    for (let p = Math.floor(y0 / MM(1000)) - 1; p * MM(1000) < y1; p++) for (let r = 0; r <= 12; r++) {
      const top = p * MM(1000) + MM(1000) - r * MM(81), bot = top - Math.min(MM(71), r * MM(81) + MM(71) > MM(1000) ? MM(1000) - r * MM(81) : MM(71));
      const ya = Math.max(bot, y0), yb = Math.min(top, y1);
      if (yb - ya < MM(8)) continue;
      const k = ((p * 13 + r) % 2 + 2) % 2, x0 = (r % 2) * L / 2 + L * (1 + ((p * 7 + r * 3) % 2 + 2) % 2), v1 = 1 - r * H / n, v0 = 1 - Math.min(n, r * H + hh) / n;
      const long = [x0 / n, v0, (x0 + 240 * sc) / n, v1], short = [x0 / n, v0, (x0 + 115 * sc) / n, v1];
      const [lF, lG] = k ? [MM(240), MM(115)] : [MM(115), MM(240)];
      boxUV(geo, F, ac + s * R * 2 - s * lF, ac + s * R * 2, OFF.eps, OFF.pan + R * 2, ya, yb, k ? long : short);
      boxUV(geo, F, aEnd + s * OFF.eps, ac + s * R * 2, OFF.pan + R * 2 - lG, OFF.pan + R * 2, ya, yb, k ? short : long);
    }
    group.add(geo.mesh(mat('pan' + key, () => stdMat(panelTex(key)))));
    return;
  }
  if (kind === 'stone') {
    const t = MM(12), gap = MM(10), hb = MM(240);
    let i = 0;
    for (let y = y0; y < y1 - MM(30); y += hb + gap, i++) {
      const yb = Math.min(y1, y + hb), [lF, lG] = i % 2 ? [MM(200), MM(400)] : [MM(400), MM(200)], q = (i * 3) % 4, uv = [(q % 2) / 2, Math.floor(q / 2) / 2, (q % 2) / 2 + 0.5, Math.floor(q / 2) / 2 + 0.5];
      boxUV(geo, F, ac + s * t - s * lF, ac + s * t, OFF.eps, OFF.pan + t, y, yb, uv);
      boxUV(geo, F, aEnd + s * OFF.eps, ac + s * t, OFF.pan + t - lG, OFF.pan + t, y, yb, uv);
    }
    group.add(geo.mesh(mat('quoin' + key, () => stdMat(quoinTex(cols)))));
    return;
  }
  if (MOD[kind]) {
    // a ventilated facade's corner: a folded aluminium angle 50 × 50 over the panels' ends, powder
    // coated in their colour (the joint behind it hides the cut edges)
    const t = MM(1.5), w = MM(50);
    boxUV(geo, F, ac + s * t - s * w, ac + s * t, OFF.pan, OFF.pan + t, y0, y1, [0.5, 0.5, 0.5, 0.5]);
    boxUV(geo, F, ac, ac + s * t, OFF.pan + t - w, OFF.pan + t, y0, y1, [0.5, 0.5, 0.5, 0.5]);
    group.add(geo.mesh(mat('angle' + key, () => new THREE.MeshStandardMaterial({ color: cols[0], metalness: 0.4, roughness: 0.45 }))));
    return;
  }
  // planken: the trim boards, the grain up
  const t = MM(22), w = MM(120), bv = 1 - 140 * 0.512 / 512, uv = [y0 / MM(1000), bv, y1 / MM(1000), 1];
  boxUV(geo, F, ac + s * t - s * w, ac + s * t, OFF.pan, OFF.pan + t, y0, y1, uv, true);
  boxUV(geo, F, ac, ac + s * t, OFF.pan + t - w, OFF.pan + t, y0, y1, uv, true);
  group.add(geo.mesh(mat('pan' + key, () => stdMat(panelTex(key)))));
}
// a facade bracket (local: x along the face, y up, z out of the wall): the foot 50 wide × 100 high on
// the wall, a paronite pad under it, the arm 80 high out to the rail's line
let _brGeo = null;
// a bracket of the subframe (кронштейн), as on site: the foot 50 × 110 × 3 aluminium on a paronite
// pad (it breaks the cold bridge), dowelled through its slot with a facade anchor; the arm — a web
// 2,5 mm tapering 80 → 60 mm out to 150 mm, a flange folded along its bottom; on its end the slide
// (удлинитель) that sets the reach, two rivets through it — its end at the rail's face, 4 mm short of the panels (it stood out 205 mm,
// through them — the owner: «со стен торчат кронштейны»). → { alu, dark } (local: x along the wall,
// y up, z out of it; the foot on the wall at z = 0)
export function bracketGeo() {
  if (_brGeo) return _brGeo;
  const b = (w, h, d, x, y, z) => new THREE.BoxGeometry(MM(w), MM(h), MM(d)).translate(MM(x), MM(y), MM(z));
  // (a pack side by side, as on site — the realist: the arm | the slide | the rail's web (x −1…+1, on the rail's line); the arm and
  // its foot K off the line, the rivets through all three)
  const K = -4.75;
  const web = (() => { const sh = new THREE.Shape([new THREE.Vector2(MM(3), MM(-40)), new THREE.Vector2(MM(150), MM(-30)), new THREE.Vector2(MM(150), MM(30)), new THREE.Vector2(MM(3), MM(40))]); const g = new THREE.ExtrudeGeometry(sh, { depth: MM(2.5), bevelEnabled: false }); g.rotateY(-Math.PI / 2); g.translate(MM(1.25 + K), 0, 0); return g.toNonIndexed(); })();
  const cyl = (r, h, x, y, z, rotX = true) => { const g = new THREE.CylinderGeometry(MM(r), MM(r), MM(h), 10); if (rotX) g.rotateX(Math.PI / 2); else g.rotateZ(Math.PI / 2); g.translate(MM(x), MM(y), MM(z)); return g.toNonIndexed(); };
  const ni = (g) => (g.index ? g.toNonIndexed() : g);
  const strip = (g) => { for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); return g; };
  // the rivets (light metal, not dark holes): two at 140 through the rail's web, the slide and the arm (the set head on the rail's side,
  // the flare on the arm's); two at 108 through the slide and the arm only (the slide's own fixing in its slot)
  const rivets = [12, -12].flatMap((y) => [cyl(2.5, 7, -2.5, y, 140, false), cyl(4.5, 1, 1.5, y, 140, false), cyl(3.5, 1.5, -6.75, y, 140, false),
    cyl(2.5, 5, -3.5, y, 108, false), cyl(4.5, 1, -0.5, y, 108, false), cyl(3.5, 1.5, -6.75, y, 108, false)]);
  // (the foot an «L» in plan: the arm on its edge, the anchor in its slot beside the arm, its head 13,5 mm off it for the key; the flange
  // folded along the arm's sloping bottom (−40 at the wall → −30 at 150), not level — the realist)
  const flange = new THREE.BoxGeometry(MM(16), MM(2.5), MM(120)).rotateX(-Math.atan(10 / 147)).translate(MM(-14), MM(-35.33), MM(90));
  const alu = [b(50, 110, 3, 19, 0, 4.5), web, flange, b(2.5, 60, 70, -2.25, 0, 128), cyl(9, 2, 19, 0, 7), cyl(6.5, 6, 19, 0, 11), ...rivets].map(ni).map(strip);
  const dark = [b(54, 114, 3, 19, 0, 1.5)].map(ni).map(strip);   // (the paronite pad; the anchor's head — zinc, with the aluminium)
  // (the parts' boxes in mm, for the tests: the pack against the rail's web)
  const mm = (g) => { g.computeBoundingBox(); const q = g.boundingBox, k = 1 / MM(1); return { x0: q.min.x * k, x1: q.max.x * k, z0: q.min.z * k, z1: q.max.z * k }; };
  const ends = (g) => { const P = g.attributes.position, k = 1 / MM(1), e = []; for (let i = 0; i < P.count; i++) e.push([P.getZ(i) * k, P.getY(i) * k]); return e; };   // (its corners [z, y])
  const parts = { arm: mm(web), flange: mm(alu[2]), slide: mm(alu[3]), foot: mm(alu[0]), anchor: mm(alu[4]), flangeTop: ends(alu[2]), rivets: [0, 6, 3, 9].map((i) => mm(rivets[i]))   /* (the two at 140 first) */ };
  return (_brGeo = { alu: mergeGeometries(alu), dark: mergeGeometries(dark), parts });
}
// a ventilated facade's corner: a folded aluminium angle 50 × 50 over the panels' ends, coated in
// their colour
function ventCorner(group, F, e, aEnd, y0, y1, key) {
  const [, , cols] = PANELS[key], s = e ? 1 : -1, ac = aEnd + s * OFF.vent, t = MM(1.5), w = MM(50), geo = new Geo();
  boxUV(geo, F, ac + s * t - s * w, ac + s * t, OFF.vent, OFF.vent + t, y0, y1, [0.5, 0.5, 0.5, 0.5]);
  boxUV(geo, F, ac, ac + s * t, OFF.vent + t - w, OFF.vent + t, y0, y1, [0.5, 0.5, 0.5, 0.5]);
  group.add(geo.mesh(mat('angle' + key, () => new THREE.MeshStandardMaterial({ color: cols[0], metalness: 0.4, roughness: 0.45 }))));
}
// the quoins: four dressed blocks (2 × 2 in the picture), a chiselled margin round each face
function quoinTex(cols) {
  const k = 'quoin' + cols.join();
  if (TEX[k]) return TEX[k];
  const n = 512, c = canvas(n), g = c.getContext('2d'), hc = canvas(n), h = hc.getContext('2d'), b = 256;
  for (let q = 0; q < 4; q++) {
    const x = (q % 2) * b, y = Math.floor(q / 2) * b, col = shade(cols[q % cols.length], 0.92 + rnd() * 0.14);
    g.fillStyle = col; g.fillRect(x, y, b, b); h.fillStyle = '#9a9a9a'; h.fillRect(x, y, b, b);
    // the rock face: lumps and flakes
    for (let i = 0; i < 260; i++) { const v = 90 + rnd() * 120, px = x + 22 + rnd() * (b - 44), py = y + 22 + rnd() * (b - 44), r = 4 + rnd() * 16; h.fillStyle = `rgba(${v},${v},${v},0.35)`; h.beginPath(); h.ellipse(px, py, r, r * (0.4 + rnd() * 0.6), rnd() * 3, 0, 7); h.fill(); }
    for (let i = 0; i < 1600; i++) { g.fillStyle = `rgba(${rnd() < 0.6 ? '30,25,20' : '255,250,240'},${0.04 + rnd() * 0.08})`; g.fillRect(x + rnd() * b, y + rnd() * b, 1 + rnd() * 3, 1 + rnd() * 2); }
    // the margin: tooled flat, fine lines across it
    h.fillStyle = '#b4b4b4'; for (const [rx, ry, rw, rh] of [[x, y, b, 18], [x, y + b - 18, b, 18], [x, y, 18, b], [x + b - 18, y, 18, b]]) h.fillRect(rx, ry, rw, rh);
    h.strokeStyle = 'rgba(120,120,120,0.5)'; h.lineWidth = 1; for (let l = 3; l < b; l += 5) { h.beginPath(); h.moveTo(x + l, y + 2); h.lineTo(x + l, y + 16); h.moveTo(x + l, y + b - 16); h.lineTo(x + l, y + b - 2); h.stroke(); }
    g.fillStyle = 'rgba(255,255,255,0.08)'; for (const [rx, ry, rw, rh] of [[x, y, b, 18], [x, y + b - 18, b, 18], [x, y, 18, b], [x + b - 18, y, 18, b]]) g.fillRect(rx, ry, rw, rh);
    // the arrises eased
    h.fillStyle = '#505050'; h.fillRect(x, y, b, 3); h.fillRect(x, y, 3, b); h.fillRect(x, y + b - 3, b, 3); h.fillRect(x + b - 3, y, 3, b);
  }
  bake(c, hc, 1.4, 0.5);
  return (TEX[k] = { map: asTex(c), normalMap: normalOf(hc, 6), roughness: 0.9 });
}

// the spatula (a steel blade 350 mm), the float (a plastic plate 280 × 140), the roll of mesh
function toolMesh(F, live) {
  const { kind, a, y } = live.tool, g = new THREE.Group();
  const n = new THREE.Vector3(F.sg * F.nx, 0, F.sg * F.nz), u = new THREE.Vector3(F.ux * F.sg, 0, F.uz * F.sg), up = new THREE.Vector3(0, 1, 0);
  g.matrixAutoUpdate = false;
  const steel = mat('steel', () => new THREE.MeshStandardMaterial({ color: 0xc9ced3, metalness: 0.9, roughness: 0.3 }));
  const grip = mat('grip', () => new THREE.MeshStandardMaterial({ color: 0x2b2f35, roughness: 0.6 }));
  const yellow = mat('grip2', () => new THREE.MeshStandardMaterial({ color: 0xe6b422, roughness: 0.5 }));
  if (kind === 'spatula') {
    // the blade flat on the wall, tilted 25° off it, the handle along its back
    const blade = new THREE.Mesh(new THREE.BoxGeometry(MM(350), MM(110), MM(1.2)), steel); blade.position.set(0, MM(40), MM(25)); blade.rotation.x = -0.45;
    const back = new THREE.Mesh(new THREE.BoxGeometry(MM(350), MM(18), MM(8)), grip); back.position.set(0, MM(90), MM(48)); back.rotation.x = -0.45;
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(MM(14), MM(16), MM(130), 12), yellow); handle.position.set(0, MM(150), MM(80)); handle.rotation.x = -0.45;
    g.add(blade, back, handle);
  } else if (kind === 'float') {
    const plate = new THREE.Mesh(new THREE.BoxGeometry(MM(280), MM(140), MM(10)), mat('pvc', () => new THREE.MeshStandardMaterial({ color: 0xe9e6dc, roughness: 0.4 }))); plate.position.z = MM(6);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(MM(200), MM(30), MM(35)), yellow); handle.position.z = MM(35);
    g.add(plate, handle);
  } else if (kind === 'roll' && live.rect) {
    const r = live.rect, vert = live.vert, len = vert ? r[2] - r[0] : r[3] - r[1];
    const roll = new THREE.Mesh(new THREE.CylinderGeometry(MM(45), MM(45), len, 20), mat('rollMat', () => new THREE.MeshStandardMaterial({ map: looseMeshTex().map, color: 0xffffff, roughness: 0.7, transparent: true, alphaTest: 0.2 })));
    const core = new THREE.Mesh(new THREE.CylinderGeometry(MM(25), MM(25), len, 12), mat('core', () => new THREE.MeshStandardMaterial({ color: 0xc8a06a, roughness: 0.8 })));
    if (vert) roll.rotation.z = core.rotation.z = Math.PI / 2;
    roll.position.z = core.position.z = MM(45); g.add(roll, core);
  }
  const off = kind === 'roll' ? OFF.loose : live.layer === 'glue' ? OFF.glue : live.layer === 'emb' ? OFF.emb : OFF.wet;
  const ta = kind === 'roll' && live.rect ? (live.vert ? (live.rect[0] + live.rect[2]) / 2 : live.end) : a, ty = kind === 'roll' && live.rect ? (live.vert ? live.end : (live.rect[1] + live.rect[3]) / 2) : y;
  g.matrix.makeBasis(u, up, n).setPosition(...W(F, ta, ty, off));
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.userData.noPick = true; } });
  if (kind !== 'roll') { g.userData.hand = true; g.userData.to = (a2, y2) => { g.matrix.setPosition(...W(F, a2, y2, off)); g.matrixWorldNeedsUpdate = true; }; }   // (the crew: moved every frame, the coat drawn anew more seldom)
  return g;
}
