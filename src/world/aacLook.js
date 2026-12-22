import * as THREE from 'three';
import { MODEL_SCALE } from '../config.js';

// The look of aerated-block masonry (the owner, 2026-12-22, a reference film: «каждый блок совсем немного отличается, и эти
// реалистичные мазки клея»): each block its own shade (a few per cent, no two groups) and its own piece of the
// surface; the joint a thin line; the glue pressed out: smooth dark strips nearly the block's height on some 38 % of the
// head joints, lens-shaped smears under 15–25 % of the bed joints, in bunches, a wide trowelled one now and then (the realist, 419). All in the shader, in the masonry's own millimetres:
// a smear runs on over the joint from block to block. Which joints are there — aGlue, an instance attribute (glueOf).
const MM = (1000 * MODEL_SCALE).toFixed(3);

// a block's tint by its own number h (0…1)
export function aacTint(c, h, cut = 0) {
  const t = ((h * 7.13) % 1 + (h * 31.7) % 1) / 2, w = ((h * 57.3) % 1 - 0.5) * 0.008, v = 0.8 * (0.86 + 0.33 * t) + cut * 0.6;   // (0,94…1,08 of the middle one; the realist 419)
  return c.setRGB(v + w, v, v * 1.035 - w);
}

// the joints of each unit: Map(unit → [ends (1: −x, 2: +x), the bed under it, the covered part of its top from, to]); from and to in parts
// of its length −0,5…0,5, + 2 (a mesh without the attribute reads 0, 0, 0, 1 — no joint)
export const NO_GLUE = [0, 0, 0, 0];
export function glueOf(units) {
  const out = new Map(), mas = (u) => u.kind === 'block' || u.kind === 'ublock' || u.lintel, rows = new Map(), free = [];
  for (const u of units) { if (!mas(u)) continue; if (u.wall != null && !u.free && u.s1 > u.s0) { const k = u.wall * 1000 + u.row; (rows.get(k) || rows.set(k, []).get(k)).push(u); } else if (u.p && u.s) free.push(u); }
  for (const [k, list] of rows) {
    const up = rows.get(k + 1) || [];
    for (const u of list) {
      if (u.lintel) continue; let e = 0, a = 1e9, b = -1e9; const L = u.s1 - u.s0, mid = (u.s0 + u.s1) / 2;
      for (const v of list) if (v !== u) { if (Math.abs(v.s1 - u.s0) < 15) e |= 1; if (Math.abs(v.s0 - u.s1) < 15) e |= 2; }
      for (const v of up) { const p = Math.max(v.s0, u.s0), q = Math.min(v.s1, u.s1); if (q - p > 5) { a = Math.min(a, p); b = Math.max(b, q); } }
      out.set(u, [e, u.row > 0 ? 1 : 0, b > a ? (a - mid) / L + 2 : 0, b > a ? (b - mid) / L + 2 : 0]);
    }
  }
  // (blocks laid one by one: by where they stand)
  const G = 0.8 / MODEL_SCALE, cell = new Map(), key = (x, y, z) => (Math.floor(x / G) * 73856093) ^ (Math.floor(y / G) * 19349663) ^ (Math.floor(z / G) * 83492791);
  for (const u of free) { const k = key(...u.p); (cell.get(k) || cell.set(k, []).get(k)).push(u); }
  const Q = new THREE.Quaternion(), X = new THREE.Vector3(), D = new THREE.Vector3(), mm = 1 / 1000 / MODEL_SCALE;
  for (const u of free) {
    if (u.lintel) continue; X.set(1, 0, 0).applyQuaternion(Q.fromArray(u.q || [0, 0, 0, 1])); let e = 0, a = 1e9, b = -1e9, bed = 0;
    if (Math.abs(X.y) < 0.05) for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) for (const v of cell.get(key(u.p[0] + i * G, u.p[1] + j * G, u.p[2] + k * G)) || []) {
      if (v === u) continue; D.set(v.p[0] - u.p[0], 0, v.p[2] - u.p[2]); const x = D.dot(X), z = Math.sqrt(Math.max(0, D.lengthSq() - x * x)), dy = v.p[1] - u.p[1], turned = v.q && u.q && Math.abs(v.q[0] * u.q[0] + v.q[1] * u.q[1] + v.q[2] * u.q[2] + v.q[3] * u.q[3]), h = turned > 0.4 && turned < 0.92 ? v.s[2] : v.s[0], gy = Math.abs(dy) - (u.s[1] + v.s[1]) / 2;
      if (z > u.s[2] * 0.6) continue;
      if (Math.abs(dy) < 12 * mm) { if (Math.abs(Math.abs(x) - (u.s[0] + h) / 2) < 15 * mm) e |= x < 0 ? 1 : 2; } else if (Math.abs(gy) < 15 * mm) { const p = Math.max(x - h / 2, -u.s[0] / 2), q = Math.min(x + h / 2, u.s[0] / 2); if (q - p < 5 * mm) continue; if (dy > 0) { a = Math.min(a, p); b = Math.max(b, q); } else bed = 1; }
    }
    out.set(u, [e, bed, b > a ? a / u.s[0] + 2 : 0, b > a ? b / u.s[0] + 2 : 0]);
  }
  return out;
}

const GLUE = 'vec3(0.205, 0.205, 0.207)';
const PRESS = `
      float aH(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.y); }
      float aN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(aH(i), aH(i + vec2(1, 0)), f.x), mix(aH(i + vec2(0, 1)), aH(i + vec2(1, 1)), f.x), f.y); }
      // how far (mm) the glue stands out of a bed joint at a point along it (a), the joint itself at j: smears in bunches, thin at their ends
      float bed(float a, float j, float much) {
        float o = 0.68 + 0.24 * (0.5 - aN(vec2(a / 1500.0, j / 900.0))), n = aN(vec2(a / 190.0, j / 61.0)), on = smoothstep(o, o + 0.27, n);
        float w = on * much * (0.6 + 0.75 * aN(vec2(a / 47.0 + 9.0, j / 61.0))) * (0.85 + 0.3 * aN(vec2(a / 17.0, j / 61.0 + 5.0)));
        w = max(w, much * 0.7 * smoothstep(0.84, 0.97, aN(vec2(a / 44.0 + 31.0, j / 53.0))));                                   // (a short wedge)
        float big = smoothstep(0.8, 0.92, aN(vec2(a / 330.0 + 7.0, j / 290.0 + 3.0)));
        if (big > 0.0) w = max(w, big * (much > 20.0 ? 74.0 : 30.0) * (0.55 + 0.75 * aN(vec2(a / 58.0 + much, j / 61.0 + 9.0))) * (0.8 + 0.4 * aN(vec2(a / 23.0 + much, j / 47.0))));
        return w; }                          // (a wide trowelled one: one in a few m²)
      // out of a head joint standing at J along the wall, in a course whose middle is at c, y over it, h the half of its height: on its one side
      // (sd: +1 — on towards larger J) a strip, on the other a lip; some only a drop
      float head(float J, float c, float y, float h, float sd) {
        float n = aN(vec2(J / 97.0, c / 71.0)); float on = smoothstep(0.55, 0.575, n); if (on <= 0.0) return 0.0;
        float sideH = aN(vec2(J / 83.0 + 40.0, c / 67.0)), k = aN(vec2(J / 59.0 + 11.0, c / 77.0)), m = aN(vec2(J / 71.0 + 77.0, c / 59.0));
        float L = m > 0.66 ? 62.0 : h * (0.78 + 0.3 * k), at = (m - 0.5) * h * 0.35, own = (sideH - 0.5) * sd > 0.0 ? 1.0 : 0.0;
        return on * mix(3.0 + 5.0 * k, 21.0 + 17.0 * k, own) * smoothstep(0.0, 42.0, L - abs(y - at)) * (0.86 + 0.28 * aN(vec2(y / 95.0, J / 97.0 + c / 71.0))); }
`;

// where a block was laid: along its length, along its thickness (mm, each the way that grows), its middle's height, its own number (0…1) + which
// way it is turned (1: its length runs back, 2: its thickness)
const _x = new THREE.Vector3(), _z = new THREE.Vector3(), K = 1000 * MODEL_SCALE, back = (v) => v.x + v.z * 0.7 < 0;
export function homeOf(P, Q, seed, out, at) {
  _x.set(1, 0, 0).applyQuaternion(Q); _z.set(0, 0, 1).applyQuaternion(Q); const bx = back(_x), bz = back(_z);
  if (bx) _x.negate(); if (bz) _z.negate();
  out[at] = P.dot(_x) * K; out[at + 1] = P.dot(_z) * K; out[at + 2] = P.y * K; out[at + 3] = Math.min(0.999, seed) + (bx ? 1 : 0) + (bz ? 2 : 0);
}

export function aacLook(m) {
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 aGlue; attribute vec4 aHome; varying vec4 vGl; varying vec2 vF; varying vec2 vHf; varying vec3 vAl; varying float vSd; varying float vDir; varying float vOut;`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>
      { vec3 an = abs(normal); float side = an.y > 0.5 ? (normal.y > 0.0 ? 0.0 : -1.0) : an.x > 0.5 ? (normal.x < 0.0 ? 2.0 : 3.0) : 1.0; vGl = aGlue; vDir = 1.0; vOut = 0.0;
      #ifdef USE_INSTANCING
        // (along the face, up it, mm from its middle; along the wall, up — where the block was laid (aHome: along its length, along its thickness,
        // its middle's height; its own number and which way it is turned): it falls, it is carried — its smears and pores go with it)
        vec3 sz = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)) * ${MM}, l = position * sz;
        float k = floor(aHome.w), sx = mod(k, 2.0) > 0.5 ? -1.0 : 1.0, sz1 = k > 1.5 ? -1.0 : 1.0; vSd = fract(aHome.w); vDir = an.x > 0.5 ? sz1 : sx;
        vF = an.y > 0.5 ? l.xz : an.x > 0.5 ? l.zy : l.xy; vHf = (an.y > 0.5 ? sz.xz : an.x > 0.5 ? sz.zy : sz.xy) * 0.5;
        vAl = vec3(an.x > 0.5 ? aHome.y + sz1 * l.z : aHome.x + sx * l.x, aHome.z + l.y, side);
        // (torn off where it was laid — moved over 3 mm: the faces of its joints are out in the open)
        mat4 aM = modelMatrix * instanceMatrix; vec3 c = aM[3].xyz * ${MM}; vOut = smoothstep(3.0, 6.0, max(abs(c.y - aHome.z), abs(dot(c, normalize(aM[0].xyz) * sx) - aHome.x)));
      #else
        // (a piece of a broken wall, a U-block cut at a corner: by its own uv — a block's face 0…1; the joint's line at its edges, no smears)
        vSd = 0.37; vDir = 0.0; vHf = vec2(300.0, 125.0); vF = (uv - 0.5) * 2.0 * vHf; vAl = vec3(vF, side); vGl = vec4(0.0, 0.0, 0.0, 1.0);
      #endif
      #ifdef AAC_SHEET
        // (a gable in one piece: uv — two blocks' courses, 603 × 506 mm; the blocks of it in the fragment)
        vAl = vec3(uv * vec2(603.0, 506.0), 1.0);
      #endif
        vec2 o = vec2(fract(vSd * 7.7), fract(vSd * 13.3)); vMapUv = vF / 300.0 + o;
      #ifdef AAC_SHEET
        vMapUv = vAl.xy / 300.0;
      #endif
      #ifdef USE_BUMPMAP
        vBumpMapUv = vMapUv;
      #endif
      }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vGl; varying vec2 vF; varying vec2 vHf; varying vec3 vAl; varying float vSd; varying float vDir; varying float vOut; float aacRelief = 0.0;
${PRESS}      // covered by glue: d — mm from the joint, w — how far it stands out there (its edge at least a pixel wide)
      float dab(float d, float w, float f) { return w < 0.8 ? 0.0 : 1.0 - smoothstep(w - f * 0.5, w + f * 0.5, d); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      {
      #ifdef AAC_SHEET
        float row = floor(vAl.y / 253.0), off = mod(row, 2.0) * 301.5, col = floor((vAl.x + off) / 603.0); vec2 vF = vec2(vAl.x + off - (col + 0.5) * 603.0, vAl.y - (row + 0.5) * 253.0), vHf = vec2(301.5, 126.5);
        float vSd = aH(vec2(col + 41.0, row + 7.0)), vDir = 1.0; vec4 vGl = vec4(3.0, row > 0.0 ? 1.0 : 0.0, 1.5, 2.5); float t0 = (aH(vec2(col + 3.0, row)) + aH(vec2(col, row + 71.0))) * 0.5; diffuseColor.rgb *= 0.8 * (0.86 + 0.33 * t0);
      #endif
        // the surface: faint clouds, no two blocks alike
        diffuseColor.rgb *= 0.965 + 0.07 * aN(vF / 95.0 + vSd * 91.0) - 0.03 * aN(vF / vec2(210.0, 16.0) + vSd * 37.0);
        // the arris: 2 mm, a shade darker
        vec2 e = vHf - abs(vF); float ed = min(e.x, e.y), fw = max(fwidth(vAl.x), fwidth(vAl.y)), px = max(fw * 1.5, 1.2), fine = 1.0 - smoothstep(1.0, 3.0, fw);
        // (an end with a block against it: inside the joint, no light there)
        float ends = floor(vGl.x + 0.5);   // (whole again: a varying of 2 comes as 1,9999)
        float qx = vF.x / (2.0 * vHf.x), over = step(vGl.z - 2.0, qx) * step(qx, vGl.w - 2.0);
        if (vAl.z > 2.5 ? ends > 1.5 : vAl.z > 1.5 ? mod(ends, 2.0) > 0.5 : vAl.z < -0.5 ? vGl.y > 0.5 : vAl.z < 0.5 && over > 0.5) {
          // (in the joint: no light there; torn open: the thin glue left on it, in patches, the block's own face where it came off)
          float left = smoothstep(0.38, 0.52, aN(vF / 70.0 + vSd * 19.0) * 0.7 + aN(vF / 13.0) * 0.3); diffuseColor.rgb *= mix(0.05, 1.0, vOut); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.34, 0.34, 0.345) * (0.9 + 0.2 * aN(vF / vec2(90.0, 5.0))), left * vOut * 0.85); }
        // the float's marks on some three in ten: soft paler strokes, steep; on one in five a dark chip or a drop
        if (vAl.z > 0.5) { float t1 = fract(vSd * 17.3), an = 0.17 + 0.25 * fract(vSd * 5.1); vec2 r1 = vec2(vF.x * cos(an) + vF.y * sin(an), vF.y * cos(an) - vF.x * sin(an));
          if (t1 < 0.3) diffuseColor.rgb *= 1.0 + 0.055 * smoothstep(0.55, 0.75, aN(vec2(r1.x / 38.0, r1.y / 190.0) + vSd * 53.0));
          if (fract(vSd * 29.7) < 0.21) { vec2 c = (vec2(fract(vSd * 61.3), fract(vSd * 83.9)) - 0.5) * 1.5 * vHf, z = (vF - c) * vec2(1.0, 0.62); float rr = 4.0 + 6.0 * fract(vSd * 97.1); diffuseColor.rgb *= 1.0 - 0.42 * (1.0 - smoothstep(rr - 1.0, rr + max(1.5, fw), length(z) + 3.0 * (aN(vF / 5.0) - 0.5))); } }
        float G = 0.0;
        if (vAl.z > 0.5) {
          float a = vAl.x, y = vAl.y, film = 0.0, th = 0.0, wy = ((aN(vec2(a, y) / 9.0) - 0.5) * 3.0 + (aN(vec2(a, y) / 3.1) - 0.5)) * fine;
          float up = vHf.y - vF.y, dn = vHf.y + vF.y;
          // over its top, where a block stands on it: hanging down
          float top = vAl.z < 1.5 ? over : step(1.0, vGl.w);
          if (top > 0.5) { float w = bed(a, y + up, 40.0); G = max(G, dab(up + wy, w, px)); th = max(th, w - up - wy); film = max(film, smoothstep(w * 2.6 + 6.0, w, up) * step(4.0, w)); }
          // over its own bed: a thinner lip
          if (vGl.y > 0.5) { float w = bed(a, y - dn, 11.0); G = max(G, dab(dn + wy, w, px)); th = max(th, w - dn - wy); film = max(film, smoothstep(w * 3.0 + 4.0, w, dn) * step(3.0, w)); }
          // along the head joints (the joint's own place along the wall: the same from both its blocks)
          float dir = vDir;
          if (vAl.z < 1.5) for (int s = 0; s < 2; s++) { float on = s == 0 ? mod(ends, 2.0) : step(1.5, ends); if (on < 0.5) continue;
            float d = s == 0 ? vHf.x + vF.x : vHf.x - vF.x; float w = head(vAl.x + dir * (s == 0 ? -d : d), y - vF.y, vF.y, vHf.y, dir * (s == 0 ? 1.0 : -1.0)); G = max(G, dab(d + wy, w, px)); th = max(th, w - d - wy); film = max(film, smoothstep(w * 2.6 + 4.0, w, d) * step(3.0, w)); }
          // (drawn along by the trowel: fine streaks, thin places where the block shows, sand in it)
          float st = aN(vec2(a / 90.0, y / 13.0)), thin = smoothstep(0.72, 0.85, aN(vec2(a / 38.0, y / 9.0) + 3.0)) * smoothstep(6.0, 1.0, th);
          float gr = 0.93 + 0.1 * st + 0.04 * (aN(vec2(a, y) / 1.7) - 0.5) * fine;
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.9, 0.9, 0.9), film * 0.5);
          diffuseColor.rgb = mix(diffuseColor.rgb, ${GLUE} * gr, G * (0.97 - 0.5 * thin));
          aacRelief = G * (min(2.0, max(th, 0.0) * 0.2) + 0.5 * st);
        }
      // (no strip of glue there — a broken piece, a gable: the joint itself. USE_INSTANCING is the vertex shader's only: told by vDir 0)
      #ifdef AAC_SHEET
        bool line = true;
      #else
        bool line = abs(vDir) < 0.5;
      #endif
        if (line) diffuseColor.rgb *= 1.0 - 0.32 * (1.0 - G) * (1.0 - smoothstep(1.5, 2.0 + fw, ed)) * min(1.0, 4.0 / max(fw, 0.01));
        diffuseColor.rgb *= 1.0 - 0.15 * (1.0 - G) * (0.7 + 0.6 * aN(vAl.xy / 290.0)) * (1.0 - smoothstep(1.0, 1.6 + fw, ed)) * min(1.0, 4.0 / max(fw, 0.01) );
      }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      #ifdef USE_BUMPMAP
        // (the glue stands 1–2 mm off the face)
        { vec2 gh = vec2(dFdx(aacRelief), dFdy(aacRelief)) / ${MM}; if (max(abs(gh.x), abs(gh.y)) > 0.0) normal = perturbNormalArb(-vViewPosition, normal, gh * 0.8, faceDirection); }
      #endif`);
  };
  m.customProgramCacheKey = () => 'aac-look-9' + (m.defines?.AAC_SHEET ? 's' : '');
  return m;
}

// the glue in the joints themselves (a strip in every bed and head joint, flush): smooth, a little darker than the blocks; under a smear
// the smear's own colour — no gutter through it
export function aacGlue() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec4 vJ; varying float vYl; varying float vHd; varying float vIn;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      { mat4 aM = modelMatrix * instanceMatrix; vec3 w = (aM * vec4(position, 1.0)).xyz * ${MM}, c = aM[3].xyz * ${MM}, T = normalize(aM[0].xyz); if (T.x + T.z * 0.7 < 0.0) T = -T;
        float H = length(aM[1].xyz) * ${MM}; vJ = vec4(dot(w, T), w.y, dot(c, T), c.y); vYl = position.y * H; vHd = H > 60.0 ? H * 0.52 : 0.0; vIn = abs(normal.z) > 0.5 ? 1.0 : 0.05; }   // (its sides within the joint: the sun leaks into 3 mm past the shadow's bias)`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vJ; varying float vYl; varying float vHd; varying float vIn;${PRESS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { float w = vHd > 0.0 ? max(head(vJ.z, vJ.w, vYl, vHd, 1.0), head(vJ.z, vJ.w, vYl, vHd, -1.0)) : bed(vJ.x, vJ.w, 40.0);
        diffuseColor.rgb = mix(vec3(0.36, 0.36, 0.365) * (0.9 + 0.2 * aN(vJ.xy / 290.0)), ${GLUE}, smoothstep(1.0, 4.0, w)) * vIn; }`);
  };
  m.customProgramCacheKey = () => 'aac-glue-3';
  return m;
}
