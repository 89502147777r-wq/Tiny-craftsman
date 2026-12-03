import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MODEL_SCALE } from '../config.js';
import { wantKit, fitKit, kitMat, mergeParts } from './openingKits.js';

// Windows, built to the opening they go into (a model of a fixed size would stretch its
// profiles): the frame and the sashes swept along real cross-sections of the profiles
// (mitred corners), the black rubber seals, the glazing beads, the double glazing with the
// spacer along its edges, the handles; outside the sill flashing, inside the window board,
// the foam in the gap round the frame. Everything in mm; the group is scaled to the model.
// Once the modelled windows have come (openingKits.js), the frame, the sashes, the glass and
// the handles are theirs, fitted to the opening; the foam, the tapes, the sill and the board stay these.
//
// The local frame of a window: x along the wall (0 = the middle of the opening), y up
// from the bottom of the opening, z across the wall (+ outside), the wall's middle at 0.
const S = 1 / 1000 / MODEL_SCALE;

export const WINDOWS = {
  pvc1: { name: 'ПВХ, одна створка', mat: 'pvc', cols: [1], sill: true },
  pvc2: { name: 'ПВХ, две створки', mat: 'pvc', cols: [1, 1], sill: true },
  pvc3: { name: 'ПВХ, три створки', mat: 'pvc', cols: [1, 0, 1], sill: true },
  pano: { name: 'Панорамное, узкий алюминий', mat: 'alu', narrow: true, maxPane: 1600 },
  portal: { name: 'Раздвижной портал', mat: 'alu', slide: true },
  // floor to ceiling: the narrow aluminium frame sunk into the floor (its bottom under the screed,
  // a drained threshold), tempered laminated glass (triplex inside) — no sill, no window board
  floor: { name: 'Витраж в пол, узкий алюминий', mat: 'alu', narrow: true, maxPane: 1500, floor: true },
  // the corner without a post: two glazed legs meeting glass to glass (a stepped unit, black
  // structural silicone in the corner), the frames only at the masonry, the floor and the slab
  corner: { name: 'Угловое остекление, стекло в стекло', mat: 'alu', corner: true },
};

// what a window can be made to: → null, or why not
const SIZES = { pvc1: [300, 9000, 300, 9000], pvc2: [500, 9000, 300, 9000], pvc3: [700, 9000, 300, 9000], pano: [300, 9000, 300, 9000], portal: [900, 9000, 900, 9000], floor: [500, 9000, 1800, 9000], corner: [500, 7000, 1200, 9000] };   // (made to any opening; only too small for the frames and sashes to fit)
export function windowFits(key, w, h) {
  const [w0, w1, h0, h1] = SIZES[key], n = WINDOWS[key].name;
  if (w < w0) return `Проём ${w} мм узок для «${n}» (от ${w0} мм) — выберите другое окно`;
  if (w > w1) return `Проём ${w} мм широк для «${n}» (до ${w1} мм) — выберите другое окно`;
  if (h < h0) return `Проём ${h} мм по высоте мал для «${n}» (от ${h0} мм)`;
  if (h > h1) return `Проём ${h} мм по высоте велик для «${n}» (до ${h1} мм)`;
  return null;
}

// cross-sections [a (in from the outer edge of the piece), d (across, + outside)], mm
const PROF = {
  // PVC frame 70 deep, 63 seen: a rebate for the sash inside
  frame: [[0, -35], [0, 35], [44, 35], [47, 32], [52, 32], [52, -22], [63, -22], [63, -32], [60, -35]],
  // PVC sash 78 deep (it stands 8 proud of the frame inside), 52 seen round the glass
  sash: [[0, -43], [0, 24], [6, 30], [44, 30], [47, 27], [47, -40], [44, -43]],
  // the glazing bead inside, sloped
  bead: [[0, -40], [0, -24], [4, -24], [18, -38], [18, -40]],
  // narrow aluminium: 25 seen, 70 deep, the glass straight in it
  alu: [[0, -35], [0, 35], [22, 35], [25, 32], [25, 8], [30, 8], [30, -6], [25, -6], [25, -32], [22, -35]],
  aluBead: [[0, -20], [0, -12], [8, -12], [8, -20]],
  // a sliding panel's aluminium sash: 45 seen, 42 deep
  slideSash: [[0, -21], [0, 21], [42, 21], [45, 18], [45, -18], [42, -21]],
  // the portal's outer frame: 50 seen, 120 deep (two tracks)
  slideFrame: [[0, -60], [0, 60], [46, 60], [50, 56], [50, -56], [46, -60]],
};

// the colour of the frame outside (the PVC is white inside — the face toward the room); white
// by default, each window its own
export const WIN_COLOURS = { white: ['Белый', 0xf1f1ec], anth: ['Антрацит', 0x383b3f], black: ['Чёрный', 0x1d1e20], grey: ['Серый', 0x8a8d91], brown: ['Шоколад', 0x4a3328], oak: ['Золотой дуб', 0x9a6638] };
const MATS = {};
function frameMat(col, alu) {
  const k = 'f' + col + (alu ? 'a' : '');
  return MATS[k] || (MATS[k] = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, color: (WIN_COLOURS[col] || WIN_COLOURS.white)[1], roughness: alu ? 0.36 : 0.32, metalness: alu ? 0.45 : 0 }));
}
// the sill flashing's paint: the frame's colour, a powder coat (metalness 0, the realist)
const SILLM = {};
export function sillMat(col) { const f = frameMat(col, true); return SILLM[col] || (SILLM[col] = new THREE.MeshStandardMaterial({ color: f.color.clone(), roughness: 0.65, metalness: 0, envMapIntensity: 0.5, side: THREE.DoubleSide })); }
export function mats() {
  if (MATS.pvc) return MATS;
  const std = (o) => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, ...o });
  MATS.pvc = std({ color: 0xf1f1ec, roughness: 0.32 });
  MATS.anth = std({ color: 0x383b3f, roughness: 0.42 });
  MATS.anthIn = MATS.pvc;   // (anthracite outside, white inside: the face toward the room)
  MATS.alu = std({ color: 0x1d1e20, roughness: 0.38, metalness: 0.55 });
  MATS.seal = std({ color: 0x101010, roughness: 0.85 });
  MATS.spacer = std({ color: 0x8b9095, roughness: 0.35, metalness: 0.8 });
  MATS.chrome = std({ color: 0xc9ccd0, roughness: 0.18, metalness: 1 });
  MATS.board = std({ color: 0xf4f3ee, roughness: 0.5 });
  MATS.foam = std({ color: 0xe6cf78, roughness: 0.95 });
  MATS.tapeOut = std({ color: 0x4a4d52, roughness: 0.9 });
  MATS.tapeIn = std({ color: 0xc9ccd0, roughness: 0.4, metalness: 0.6 });
  // solar-control glazing: a little mirrored, ~35–40 % of the light through (two panes:
  // ≈ 0,64² ≈ 0,4), the sky and the site in it
  MATS.glass = new THREE.MeshPhysicalMaterial({ color: 0x6f838d, roughness: 0.03, metalness: 0.6, transparent: true, opacity: 0.36, ior: 1.6, specularIntensity: 1, envMapIntensity: 1.6, depthWrite: false, side: THREE.DoubleSide });
  return MATS;
}

// a rectangle of profile swept round [x0, x1] × [y0, y1] at depth z (mitred corners)
export function sweep(out, x0, y0, x1, y1, prof, z = 0, sides = [1, 1, 1, 1]) {
  const pos = [];
  const at = (side, a) => [
    [[x0 + a, y0 + a], [x1 - a, y0 + a]],   // bottom
    [[x1 - a, y0 + a], [x1 - a, y1 - a]],   // right
    [[x1 - a, y1 - a], [x0 + a, y1 - a]],   // top
    [[x0 + a, y1 - a], [x0 + a, y0 + a]],   // left
  ][side];
  for (let s = 0; s < 4; s++) {
    if (!sides[s]) continue;
    for (let k = 0; k < prof.length; k++) {
      const p = prof[k], q = prof[(k + 1) % prof.length], A = at(s, p[0]), B = at(s, q[0]);
      const v = [[...A[0], z + p[1]], [...A[1], z + p[1]], [...B[1], z + q[1]], [...B[0], z + q[1]]];
      pos.push(...v[0], ...v[1], ...v[2], ...v[0], ...v[2], ...v[3]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  out.push(g);
}
// a prism over a plan quad q [[x, z] × 4] from bot(x, z) to top(x, z) (flat normals, no uv — merges with box())
export function prism(out, q, top, bot) {
  const T = q.map(([x, z]) => [x, top(x, z), z]), B = q.map(([x, z]) => [x, bot(x, z), z]), pos = [];
  const tri = (a, b, c) => pos.push(...a, ...b, ...c), quad = (a, b, c, d) => { tri(a, b, c); tri(a, c, d); };
  quad(T[0], T[1], T[2], T[3]); quad(B[3], B[2], B[1], B[0]);
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; quad(B[i], B[j], T[j], T[i]); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  out.push(g);
}
// The sill flashing under glazing on a slab's edge in a frame of columns (373+, the realist): aluminium 2 mm in the frame's colour,
// from under the frame (its top 2 mm under the frame's bottom `yb`, over the support) out at 5°, `D` deep from the frame's outer face
// (to the facade's plane + 40), the drip 22 down with an 8 mm kick out at 45°; an end against a support — a stop-end 25 up, 5 off it;
// an end at a corner — mitred on the diagonal (the other leg's sill meets it there). In the caller's plan: x along [x0, x1], the
// frame's outer face at z0, outward toward z0 + sz·D; `m0` / `m1` — that end mitred (x0 − (z − z0)·sz… on the diagonal)
export const SILL = { slope: Math.tan((5 * Math.PI) / 180), t: 2, drip: 22, kick: 8, cap: 25, off: 5, over: 40, terrace: 600, clad: 0, below: 20 };   // (clad: the facade's coats on the slab's edge — 0 while it is bare (the drip 40 past the concrete); 108 with them)   // (the floor on past 600 mm out from the columns: a terrace / a balcony — its own fall and membrane, no sill)
export function sillFlash(out, x0, x1, z0, D, yb, sz = 1, m0 = false, m1 = false, swap = false) {
  const P = (x, z) => (swap ? [z, x] : [x, z]), top = (x, z) => yb - 2 - Math.abs(z - z0) * SILL.slope;
  const xa = (d) => (m0 ? x0 - d : x0), xb = (d) => (m1 ? x1 + d : x1), zo = z0 + sz * D, t = SILL.t;
  const at = (fn) => (a, b) => { const [x, z] = swap ? [b, a] : [a, b]; return fn(x, z); };
  // the shelf
  prism(out, [P(xa(0), z0), P(xb(0), z0), P(xb(D), zo), P(xa(D), zo)], at(top), at((x, z) => top(x, z) - t));
  // the drip down its front, then the kick
  // (the drip down to 20 under the top of what it stands over — the floor's top at y 0, the kick's lowest point there: no gap under it)
  const yo = top(0, zo), dz = sz * t, k = SILL.kick * Math.SQRT1_2, yd = -SILL.below + k + t;
  prism(out, [P(xa(D - t), zo - dz), P(xb(D - t), zo - dz), P(xb(D), zo), P(xa(D), zo)], () => yo, () => yd);
  prism(out, [P(xa(D), zo), P(xb(D), zo), P(xb(D + k), zo + sz * k), P(xa(D + k), zo + sz * k)], at((x, z) => yd - Math.abs(z - zo)), at((x, z) => yd - Math.abs(z - zo) - t));
  // the stop-ends: the whole section closed — 25 up over the shelf, down the drip's leg and its kick
  for (const [m, x, s] of [[m0, x0, 1], [m1, x1, -1]]) {
    if (m) continue;
    prism(out, [P(x, z0), P(x + s * t, z0), P(x + s * t, zo), P(x, zo)], at((xx, z) => top(xx, z) + SILL.cap), at((xx, z) => top(xx, z) - t));
    prism(out, [P(x, zo - dz), P(x + s * t, zo - dz), P(x + s * t, zo + sz * k), P(x, zo + sz * k)], () => yo + SILL.cap, () => -SILL.below);
  }
}
export function box(out, cx, cy, cz, sx, sy, sz, rx = 0) {
  const g = new THREE.BoxGeometry(sx, sy, sz);
  if (rx) g.rotateX(rx);
  g.translate(cx, cy, cz);
  g.deleteAttribute('uv');
  out.push(g.toNonIndexed());
}
// a glazing unit: two panes, the spacer along the edges between them, the seals over it
export function glazing(G, x0, y0, x1, y1, z, gap = 16) {
  const w = x1 - x0, h = y1 - y0, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  for (const dz of [-gap / 2 - 2, gap / 2 + 2]) box(G.glass, cx, cy, z + dz, w, h, 4);
  sweep(G.spacer, x0 + 2, y0 + 2, x1 - 2, y1 - 2, [[0, -gap / 2], [0, gap / 2], [9, gap / 2], [9, -gap / 2]], z);
}

// The window `key` for an opening w × h (mm) in a wall t thick: a THREE.Group in the model's
// scale, its origin at the middle of the bottom of the opening, in the middle of the wall
// opt.recess — glazing set back in a recess under a slab (windowFit.recessAt): its top a sliding joint 25 mm under the slab
// (the slab bends — the glass must not take it), on a warm support profile 60 mm over the slab, a drain grate before it outside
export function buildWindow(key, w, h, t = 300, col = 'white', opt = {}) {
  const P = WINDOWS[key], M = mats(), rec = !!opt.recess && !!P.floor, frm = !!opt.frame && !rec && !P.sill, gap = frm ? 12 : 18;   // (frm: in a bay of a frame of columns on a bare slab — on a support 60, the joints closed, a sill flashing out to the facade's plane)
  const G = { frame: [], inner: [], seal: [], bead: [], glass: [], spacer: [], chrome: [], board: [], foam: [], tapeOut: [], tapeIn: [], sillF: [], grate: [] };
  // (a recess's frame is made narrower by the finish that laps 25 onto it — 100 on the cheeks, 134 under the soffit (the realist):
  // extension profiles of its colour fill from it to the masonry and to the concrete, the sliding joint 25 over them)
  const X0 = rec ? -w / 2 + 75 : -w / 2 + gap, X1 = rec ? w / 2 - 75 : w / 2 - gap, Y0 = rec || frm ? 60 : P.floor ? -40 : (P.sill ? 30 : 10) + gap, Y1 = rec ? h - 109 : frm ? h : h - (opt.recess ? 25 : gap);   // (a floor-to-ceiling frame: its bottom 40 under the opening's floor — the screed goes over it)   // the frame's outside (a sill support profile under a PVC frame)
  const zF = t / 2 - 35 - 70;   // the frame stands in the outer part of the wall, 70 in from its face
  if (rec) {
    // the extension profiles: each side from the floor's profile to the top, over the frame to the sliding joint; the joint's tape
    for (const sd of [-1, 1]) box(G.frame, sd * (w / 2 - 37.5), (Y0 + h - 25) / 2, zF, 75, h - 25 - Y0, 70);
    box(G.frame, 0, (Y1 + h - 25) / 2, zF, X1 - X0, h - 25 - Y1, 70);
    box(G.tapeOut, 0, h - 12.5, zF, w, 25, 60);
  } else {
  // the foam in the gap round it, a little back from the faces of the frame
  sweep(G.foam, X0 - gap, Y0 - gap, X1 + gap, Y1 + gap, [[0, -28], [0, 28], [gap, 28], [gap, -28]], zF);
  // over it the tapes: outside the grey pre-compressed tape (ПСУЛ — the foam must stay dry),
  // inside the foil vapour barrier tape
  sweep(G.tapeOut, X0 - gap - 6, Y0 - gap - 6, X1 + gap + 6, Y1 + gap + 6, [[0, 34], [0, 36], [gap + 14, 36], [gap + 14, 34]], zF, P.sill ? [0, 1, 1, 1] : [1, 1, 1, 1]);
  sweep(G.tapeIn, X0 - gap - 6, Y0 - gap - 6, X1 + gap + 6, Y1 + gap + 6, [[0, -36], [0, -34], [gap + 14, -34], [gap + 14, -36]], zF, P.sill ? [0, 1, 1, 1] : [1, 1, 1, 1]);
  }
  if (P.slide) {
    // the portal: a deep frame, two big panels in two tracks, the one inside slides over
    sweep(G.frame, X0, Y0, X1, Y1, PROF.slideFrame, zF);
    const F = 50, mid = (X0 + X1) / 2, lap = 30;
    const panel = (a, b, z, handle) => {
      sweep(G.frame, a, Y0 + F, b, Y1 - F, PROF.slideSash, z);
      sweep(G.seal, a + 45, Y0 + F + 45, b - 45, Y1 - F - 45, [[0, -8], [0, 8], [3, 8], [3, -8]], z);
      glazing(G, a + 42, Y0 + F + 42, b - 42, Y1 - F - 42, z, 16);
      if (handle) {
        // a long pull bar on the inside of the panel
        const hx = handle < 0 ? a + 22 : b - 22, hy = Y0 + (Y1 - Y0) * 0.45;
        box(G.chrome, hx, hy, z - 21 - 30, 22, Math.min(900, (Y1 - Y0) * 0.4), 22);
        for (const s of [-1, 1]) box(G.chrome, hx, hy + s * Math.min(380, (Y1 - Y0) * 0.17), z - 21 - 15, 16, 16, 30);
      }
    };
    panel(X0 + F, mid + lap, zF + 26, 0);          // outside, fixed
    panel(mid - lap, X1 - F, zF - 26, -1);         // inside, slides
    // the threshold track
    box(G.chrome, (X0 + X1) / 2, Y0 + 6, zF, X1 - X0 - 2 * F, 12, 100);
  } else if (P.narrow) {
    // panoramic: the narrow aluminium frame, split into panes by mullions as it needs; a frame is up to 6 m (carriage, its
    // expansion) — wider: frames side by side on coupling mullions 60 mm with a steel core; glass over 3,2 m high (a float sheet
    // is 3210): a transom 70 mm at 2,7 m, the panes ≤ 3 m
    const F = 25, CW = 60, nf = Math.max(1, Math.ceil((X1 - X0) / 6000)), fw = (X1 - X0 - (nf - 1) * CW) / nf;
    const yT = Y1 - Y0 > 3200 ? Y0 + 2700 : null, rows = yT ? [[Y0 + F, yT - 35], [yT + 35, Y1 - F]] : [[Y0 + F, Y1 - F]];
    for (let f = 0; f < nf; f++) {
      const fa = X0 + f * (fw + CW), fb = fa + fw;
      sweep(G.frame, fa, Y0, fb, Y1, PROF.alu, zF);
      if (f > 0) box(G.frame, fa - CW / 2, (Y0 + Y1) / 2, zF, CW, Y1 - Y0, 90);
      if (yT) box(G.frame, (fa + fb) / 2, yT, zF, fb - fa - 2 * F, 70, 70);
      const n = Math.max(1, Math.ceil((fb - fa - 2 * F) / P.maxPane)), mw = 50, pw = (fb - fa - 2 * F - (n - 1) * mw) / n;
      for (let i = 0; i < n; i++) {
        const a = fa + F + i * (pw + mw), b = a + pw;
        if (i > 0) box(G.frame, a - mw / 2, (Y0 + Y1) / 2, zF, mw, Y1 - Y0 - 2 * F, 70);
        for (const [r0, r1] of rows) {
          glazing(G, a + 2, r0 + 2, b - 2, r1 - 2, zF + 2, 16);
          sweep(G.seal, a, r0, b, r1, [[0, 12], [0, 16], [5, 16], [5, 12]], zF);
          sweep(G.bead, a, r0, b, r1, PROF.aluBead, zF);
        }
      }
    }
    // (in the floor: a drained threshold track over the sunk frame, flush with the floor)
    if (P.floor && !rec) box(G.frame, (X0 + X1) / 2, 2, zF, X1 - X0, 4, 90);
  } else {
    // PVC: the frame, mullions between the columns, a sash (with a handle) or a fixed pane in each
    sweep(G.frame, X0, Y0, X1, Y1, PROF.frame, zF);
    const F = 52, n = P.cols.length, mw = 76;
    const cw = (X1 - X0 - 2 * F - (n - 1) * mw) / n;
    for (let i = 0; i < n; i++) {
      const a = X0 + F + i * (cw + mw), b = a + cw;
      if (i > 0) {
        // the mullion: the frame's profile both ways
        box(G.frame, a - mw / 2, (Y0 + Y1) / 2, zF + 6, mw, Y1 - Y0 - 2 * F, 58);
        box(G.frame, a - mw / 2, (Y0 + Y1) / 2, zF - 28, mw - 24, Y1 - Y0 - 2 * F, 14);
      }
      if (P.cols[i]) {
        // the sash: over the frame's rebate by 8 mm all round
        const sa = a - 8, sb = b + 8, sy0 = Y0 + F - 8, sy1 = Y1 - F + 8;
        sweep(G.frame, sa, sy0, sb, sy1, PROF.sash, zF);
        sweep(G.seal, sa - 2, sy0 - 2, sb + 2, sy1 + 2, [[0, -27], [0, -22], [4, -22], [4, -27]], zF);
        sweep(G.seal, sa + 47, sy0 + 47, sb - 47, sy1 - 47, [[0, 24], [0, 28], [4, 28], [4, 24]], zF);
        sweep(G.bead, sa + 47, sy0 + 47, sb - 47, sy1 - 47, PROF.bead, zF);
        glazing(G, sa + 44, sy0 + 44, sb - 44, sy1 - 44, zF - 4, 16);
        // the handle on the stile away from the hinges (toward the middle of the window), inside
        const right = n === 1 ? true : i < n / 2, hx = right ? sb - 26 : sa + 26, hy = Math.min(sy0 + (sy1 - sy0) * 0.5, sy0 + 1100);
        box(G.board, hx, hy, zF - 43 - 6, 32, 78, 12);
        box(G.board, hx, hy - 52, zF - 43 - 26, 22, 120, 16);
      } else {
        sweep(G.seal, a, Y0 + F, b, Y1 - F, [[0, 24], [0, 28], [4, 28], [4, 24]], zF);
        sweep(G.bead, a, Y0 + F, b, Y1 - F, PROF.bead, zF);
        glazing(G, a - 4, Y0 + F - 4, b + 4, Y1 - F + 4, zF - 4, 16);
      }
    }
  }
  if (frm) {
    // the support 60 under the frame, the joints at the columns closed (4 in from the frame's face), the sill flashing out to the
    // facade's plane (the slab's edge + 108) + 40
    box(G.tapeOut, (X0 + X1) / 2, Y0 / 2, zF, X1 - X0, Y0, 70);
    for (const sd of [-1, 1]) box(G.seal, sd * (w / 2 - gap / 2), (Y0 + h) / 2, zF - 2, gap, h - Y0, 66);
    const z0 = zF + 35, e = opt.frame.e ?? t / 2 + 100;
    if (e - t / 2 <= SILL.terrace) sillFlash(G.sillF, -w / 2 + SILL.off, w / 2 - SILL.off, z0, e + (opt.frame.clad ?? SILL.clad) + SILL.over - z0, Y0, 1);
  }
  if (P.sill) {
    // outside: the sill flashing — out past the face of the wall, sloped, a drip at its edge
    const zo = zF + 35, out = t / 2 - zo + 40, ys = Y0 - 4;
    box(G.sillF, 0, ys - 12, zo + out / 2, w + 40, 2, out, 0.14);
    box(G.sillF, 0, ys - 12 - Math.sin(0.14) * out / 2 - 9, zo + out - 1, w + 40, 18, 2);
    // the support profile under the frame
    box(G.sillF, 0, Y0 - 15, zF, X1 - X0, 30, 60);
    // inside: the window board, 40 thick, into the reveals 50 each side, 50 past the wall
    const zi = zF - 35, inn = zi + t / 2 + 50;
    box(G.board, 0, Y0 - 20, zi - inn / 2, w + 100, 40, inn);
  }
  if (rec) {
    // the warm support profile under the frame (PUR, 60 high, 90 deep) on the slab
    box(G.tapeOut, (X0 + X1) / 2, Y0 / 2, zF, X1 - X0, Y0, 90);
    // outside along it: a linear drain, its stainless slot grate 120 wide over a dark channel, 15 mm off the frame
    const zc = zF + 35 + 15 + 60, L = w - 2 * 108 - 20;   // (between the faces of the cheeks' finish, 10 off each)
    box(G.seal, 0, 0.5, zc, L, 1, 120);
    // (its top 3 mm over the floor outside: the channel is set in the concrete)
    for (const sd of [-1, 1]) box(G.grate, 0, 2, zc + sd * 56, L, 2, 8);
    for (let x = -L / 2 + 8; x <= L / 2 - 8; x += 15) box(G.grate, x, 2, zc, 6, 2, 104);
  }
  const g = new THREE.Group();
  // the modelled window (openingKits.js), when it has come: its frame, sashes, glass, handles
  // instead of the drawn ones (the foam, the tapes, the sill and the board stay ours)
  const kit = windowKit(key);
  if (kit) {
    for (const k of ['frame', 'inner', 'seal', 'bead', 'glass', 'spacer', 'chrome']) G[k] = [];
    if (rec) { const zc = zF + 35 + 15 + 60; box(G.seal, 0, 0.5, zc, w - 2 * 108 - 20, 1, 120); }
    // (the aluminium one: frame by frame on the coupling mullions, row by row over the transom)
    if (P.narrow && !P.slide) {
      const CW = 60, nf = Math.max(1, Math.ceil((X1 - X0) / 6000)), fw = (X1 - X0 - (nf - 1) * CW) / nf, yT = Y1 - Y0 > 3200 ? Y0 + 2700 : null;
      for (let f = 0; f < nf; f++) { const fa = X0 + f * (fw + CW), fb = fa + fw;
        if (f > 0) box(G.frame, fa - CW / 2, (Y0 + Y1) / 2, zF, CW, Y1 - Y0, 90);
        if (yT) { kitWindow(g, kit, P, fa, fb, Y0, yT, zF, col, M); kitWindow(g, kit, P, fa, fb, yT, Y1, zF, col, M); } else kitWindow(g, kit, P, fa, fb, Y0, Y1, zF, col, M); }
    } else kitWindow(g, kit, P, X0, X1, Y0, Y1, zF, col, M);
  }
  for (const [k, list] of Object.entries(G)) {
    if (!list.length) continue;
    const fm = frameMat(col, P.mat === 'alu');
    const mat = k === 'grate' ? M.chrome : k === 'sillF' && frm ? sillMat(col) : k === 'frame' || k === 'sillF' ? fm : k === 'inner' ? M.pvc : k === 'bead' ? fm : k === 'board' ? (P.mat === 'pvc' || P.mat === 'anth' ? M.pvc : M.board) : M[k];
    const mesh = new THREE.Mesh(mergeGeometries(list.map((q) => (q.index ? q.toNonIndexed() : q)), false), mat);
    mesh.castShadow = k !== 'glass'; mesh.receiveShadow = k !== 'glass';
    if (k === 'glass') mesh.renderOrder = 2;
    g.add(mesh);
  }
  g.scale.setScalar(S);
  g.userData.window = { key, w, h, col };
  if (frm) Object.assign(g.userData.window, { frm: true, Y0, Y1, gap });
  if (P.narrow && !P.slide) Object.assign(g.userData.window, { frames: Math.max(1, Math.ceil((X1 - X0) / 6000)), rows: Y1 - Y0 > 3200 ? 2 : 1, Y0, Y1, grate: G.grate.length > 0, grateTop: G.grate.length ? Math.max(...G.grate.map((q) => { q.computeBoundingBox(); return q.boundingBox.max.y; })) : null, grateL: G.grate.length ? Math.max(...G.grate.map((q) => { q.computeBoundingBox(); return q.boundingBox.max.x; })) * 2 : null, X0 });
  return g;
}

// which model a window is made of: a PVC one of tilt-and-turn sashes, the narrow aluminium ones
// of the aluminium window, the portal of the lift-and-slide one; → null while it hasn't come
export function windowKit(key) {
  const P = WINDOWS[key];
  if (!P || P.corner) return null;
  const k = P.slide ? 'w_slide' : P.mat === 'alu' ? 'w_alu' : 'w_tilt';
  return wantKit(k) ? k : null;
}
// the modelled window over [X0, X1] × [Y0, Y1], its outer face at the drawn frame's (zF + 35):
// one model a sash (a PVC window of three: three of them side by side, their frames together
// the mullions), the narrow aluminium one a pane of up to 1600, the portal a pair of panels to 3 m
function kitWindow(g, kit, P, X0, X1, Y0, Y1, zF, col, M) {
  const W = X1 - X0, n = kit === 'w_tilt' ? P.cols.length : kit === 'w_alu' ? Math.max(1, Math.round(W / 1800)) : Math.max(1, Math.round(W / 3200));
  const hex = (WIN_COLOURS[col] || WIN_COLOURS.white)[1], alu = P.mat === 'alu';
  const depth = kit === 'w_tilt' ? 128 : kit === 'w_alu' ? 70 : 130;
  const by = new Map();
  for (let i = 0; i < n; i++) {
    const a = X0 + W * i / n, b = X0 + W * (i + 1) / n;
    for (const q of fitKit(kit, a, b, Y0, Y1, zF + 35 - depth / 2, { split: !alu, depth })) {
      const mat = q.role === 'frame' ? kitMat(q.mat, hex, { roughness: alu ? 0.36 : 0.34, metalness: alu ? 0.45 : 0 })
        : q.role === 'frameIn' ? kitMat(q.mat, 0xf1f1ec, { roughness: 0.34, metalness: 0 })   // (white inside: the face toward the room)
        : q.role === 'glass' || q.role === 'frosted' ? M.glass
        : q.role === 'seal' ? M.seal
        : kitMat(q.mat, null, q.role === 'metal' ? { roughness: 0.3 } : {});
      (by.get(mat) || by.set(mat, []).get(mat)).push(q.geo);
    }
  }
  for (const [mat, list] of by) {
    const mesh = new THREE.Mesh(mergeParts(list, mergeGeometries), mat);
    mesh.castShadow = mat !== M.glass; mesh.receiveShadow = mat !== M.glass;
    if (mat === M.glass) mesh.renderOrder = 2;
    g.add(mesh);
  }
}

// Corner glazing for a corner opening `c` (findCorners): the group in the model's scale, its origin
// at the outer corner at the bottom of the opening; local x along leg A (from the corner toward its
// masonry), local z along leg B — both glass lines 105 mm in from the outer faces, meeting there.
export function buildCorner(c, h, col = 'anth') {
  // (373, the realist: the frame fixed all round — on a warm support profile 60 over a bare floor, 12 mm to the support with the
  // joint closed, the head a sliding channel tight under the slab with the glass 25 into it; fields ≤ 3 m between mullions 50,
  // a transom at 2,7 m over 3,2 m; the stepped unit — one outer pane over the corner, the black enamel and the spacer at its edge)
  const M = mats(), G = { frame: [], seal: [], glass: [], spacer: [] }, Q = 105, gap = 12, F = 50, low = c.floor ? 60 : 28, FIELD = 3000;
  const legs = [[c.wA, false], [c.wB, true]];
  const glassTop = h - 25, tr = h - low > 3200 ? 2700 : null;
  const info = { low, gap, glassTop, head: h, transom: tr, fields: [] };
  for (const [w, B] of legs) {
    // in the leg's own terms: s along it from the corner, n across (0 = its glass line; outside n < 0)
    const put = (list, s0, s1, y0, y1, n0, n1) => { const sm = (s0 + s1) / 2, nm = (n0 + n1) / 2; if (B) box(list, Q + nm, (y0 + y1) / 2, sm, n1 - n0, y1 - y0, s1 - s0); else box(list, sm, (y0 + y1) / 2, Q + nm, s1 - s0, y1 - y0, n1 - n0); };
    const bx = (s0, s1, y0, y1, n0, n1) => put(G.frame, s0, s1, y0, y1, n0, n1);
    const end = w - gap, s00 = Q - 35;
    // the support under it on a bare floor (dark, matt), the frame: at the support, along the floor, the head under the slab
    if (c.floor) put(G.seal, s00, end, 0, low, -35, 35);
    bx(end - F, end, low, h, -35, 35);
    bx(s00, end, low, low + F, -35, 35);
    bx(s00, end, h - F, h, -35, 35);
    // the joint at the support closed (the tape / sealant 4 mm in from the face)
    put(G.seal, end, w, low, h, -31, 35);
    // the fields: from the corner to the frame at the support, ≤ 3 m each, mullions 50 between
    const a0 = Q, a1 = end - F, nF = Math.max(1, Math.ceil((a1 - a0) / FIELD)), cuts = [];
    for (let k = 1; k < nF; k++) { const m = a0 + (a1 - a0) * k / nF; cuts.push(m); bx(m - F / 2, m + F / 2, low, h, -35, 35); }
    if (tr) bx(a0, a1, tr - F / 2, tr + F / 2, -35, 35);
    const rows = tr ? [[low + F + 2, tr - F / 2 - 2], [tr + F / 2 + 2, glassTop]] : [[low + F + 2, glassTop]];
    const edges = [a0, ...cuts, a1];
    info.fields.push(edges.slice(1).map((e, k) => Math.round(e - edges[k] - (k ? F / 2 : 0) - (k < nF - 1 ? F / 2 : 0))));
    for (let k = 0; k < nF; k++) {
      const e0 = k ? edges[k] + F / 2 + 2 : null, e1 = (k < nF - 1 ? edges[k + 1] - F / 2 : a1) - 2;
      for (const [y0, y1] of rows) {
        // the corner field: leg A's outer pane runs on over the corner, leg B's stops at its inner face; the inner panes butt
        for (const dn of [-12, 12]) {
          const s0 = e0 ?? (dn < 0 ? (B ? Q - 9 : Q - 15) : (B ? Q + 15 : Q + 9));
          put(G.glass, s0, e1, y0, y1, dn - 3, dn + 3);
        }
        // the spacers: at the support / the mullions, and along the inner pane's corner edge
        put(G.spacer, e1 - 8, e1, y0, y1, -8, 8);
        if (e0 != null) put(G.spacer, e0, e0 + 8, y0, y1, -8, 8);
        else { const si = B ? Q + 15 : Q + 9; put(G.spacer, si, si + 8, y0, y1, -8, 8);
          // the black enamel on the outer pane's inside over the corner — hides the spacer
          put(G.seal, B ? Q - 9 : Q - 15, (B ? Q - 9 : Q - 15) + 30, y0, y1, -8.6, -8.9 + 0.6); }
      }
    }
  }
  // (a frame's corner on a slab's edge: the sill flashing of each leg out to the facade's plane + 40, mitred where they meet)
  if (c.frame && c.eA != null && c.eB != null) {
    const fl = [];
    for (const [w, B, e] of [[c.wA, false, c.eA], [c.wB, true, c.eB]]) if (e <= SILL.terrace) sillFlash(fl, Q - 35, w - SILL.off, Q - 35, Q - 35 + e + (c.clad ?? SILL.clad) + SILL.over, low, -1, true, false, B);
    G.sill = fl;
  }
  // the corner: black structural silicone down the joint
  box(G.seal, Q - 12, (low + h) / 2, Q - 12, 10, h - low - 2 * F, 10);
  const g = new THREE.Group();
  for (const [k, list] of Object.entries(G)) {
    if (!list.length) continue;
    const mesh = new THREE.Mesh(mergeGeometries(list.map((q) => (q.index ? q.toNonIndexed() : q)), false), k === 'frame' ? frameMat(col, true) : k === 'sill' ? sillMat(col) : M[k]);
    mesh.castShadow = k !== 'glass'; mesh.receiveShadow = k !== 'glass';
    if (k === 'glass') mesh.renderOrder = 2;
    g.add(mesh);
  }
  // the basis: x → dA, z → dB (a mirror when B turns the other way: the materials are two-sided)
  g.matrixAutoUpdate = false;
  g.userData.corner = true;
  g.userData.window = { key: 'corner', w: c.wA, h, col };
  g.userData.cornerInfo = info;
  return g;
}
