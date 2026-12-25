import * as THREE from 'three';
import { TRAY, LOAM_TILE, MATERIALS, CONCRETE, MODEL_SCALE, RESCALE, SOIL_TILE } from '../config.js';
import { STOCHASTIC_GLSL, stochasticChunks, stochasticUniforms, textureMean } from '../render/stochastic.js';
import { innerCorner } from './plotShape.js';

// The soil of the plot.
//   • untouched ground: sand photo, stochastically tiled (no repeats), patches
//   • cut faces and pit floors: moist, layered — every pass of the shovel deeper
//     is a darker layer with a wavy boundary
//   • spoil (loose soil): the colour of the layer it was dug from (the terrain
//     keeps that depth per cell: aSoil.w)
//   • loose sand / crushed stone: their photo textures (aMat = share of each in
//     the top 2 mm, from the terrain layers)
//   • chalk line of the setting-out, levelling overlay (нивелир), the rounded
//     tray corner
// Two variants share the colouring: "full" (stochastic photo texturing) and
// "light" (plain texture lookups, for devices whose GPU cannot build the full one).

// shared GLSL: layer colour for a depth below the original surface
// the stones of the aggregate and a smooth noise (shared with the concrete in the U-blocks)
// the photo of fresh concrete / mortar the owner chose (Poly Haven CC0 «Rough Concrete», 1,23 m a tile): its grain and relief
// on the top of what is cast — the colour of the paste and of the set grey kept, the photo's light and dark and a little of its tint
let _conc = null;
export function concTex() {
  if (_conc) return _conc;
  const L = new THREE.TextureLoader(), set = (t, srgb) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  _conc = { d: set(L.load('assets/textures/rough_concrete/diff.jpg'), true), n: set(L.load('assets/textures/rough_concrete/nor_gl.jpg'), false) };
  return _conc;
}
export const CONC_PHOTO_GLSL = /* glsl */ `
  uniform sampler2D tConcD;
  uniform sampler2D tConcN;
  // p: model units on the surface → [detail (light/dark about 1), tint (its colour, mean 1)]
  vec4 tcPhoto(vec2 p) { vec3 ph = texture(tConcD, p * ${(9000/860/1.23).toFixed(5)}).rgb; float l = dot(ph, vec3(0.3333)); return vec4(clamp(l / 0.4261, 0.45, 1.7), ph / max(1e-3, l) * 0.3333 * 3.0); }
  vec2 tcPhotoN(vec2 p) { return texture(tConcN, p * ${(9000/860/1.23).toFixed(5)}).xy * 2.0 - 1.0; }
`;
// the masonry mortar (the bed spread with the trowel, what is pressed out from under a brick, the joints): the same photo
// (the owner's choice), finer — a sand mortar, not concrete: a tile of 0,45 m — projected on the faces by the world normal
// (three planes), so it shows on the top of a bed and on the sides of a joint alike, and stays put when a brick moves.
// k: how strongly the photo's light and dark show (fresh wet mortar — less, set — more); tint: how much of its colour
export function mortarPhoto(m, { tile = 0.35, k = 0.8, tint = 0.2 } = {}) {
  const sc = 1.23 / tile;
  m.userData.photo = true;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { tConcD: { value: concTex().d }, tConcN: { value: concTex().n }, uMortK: { value: k }, uMortSc: { value: sc }, uMortT: { value: tint } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMWPos;\nvarying vec3 vMWNrm;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n{ vec4 mwp = vec4(transformed, 1.0); vec3 mwn = objectNormal;\n#ifdef USE_INSTANCING\nmwp = instanceMatrix * mwp; mwn = mat3(instanceMatrix) * mwn;\n#endif\nvMWPos = (modelMatrix * mwp).xyz; vMWNrm = normalize(mat3(modelMatrix) * mwn); }');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${CONC_PHOTO_GLSL}\nuniform float uMortK;\nuniform float uMortSc;\nuniform float uMortT;\nvarying vec3 vMWPos;\nvarying vec3 vMWNrm;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        { vec3 an = abs(normalize(vMWNrm)); an /= max(1e-4, an.x + an.y + an.z);
          vec4 px = tcPhoto(vMWPos.zy * uMortSc), py = tcPhoto(vMWPos.xz * uMortSc), pz = tcPhoto(vMWPos.xy * uMortSc);
          float d = px.x * an.x + py.x * an.y + pz.x * an.z; vec3 t = px.yzw * an.x + py.yzw * an.y + pz.yzw * an.z;
          diffuseColor.rgb *= mix(1.0, d, uMortK) * mix(vec3(1.0), t, uMortT); }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 an = abs(normalize(vMWNrm)); an /= max(1e-4, an.x + an.y + an.z);
          vec2 nx = tcPhotoN(vMWPos.zy * uMortSc), ny = tcPhotoN(vMWPos.xz * uMortSc), nz = tcPhotoN(vMWPos.xy * uMortSc);
          vec3 wp = vec3(0.0, nx.y, nx.x) * an.x + vec3(ny.x, 0.0, ny.y) * an.y + vec3(nz.x, nz.y, 0.0) * an.z;
          normal = normalize(normal + (viewMatrix * vec4(wp, 0.0)).xyz * 0.9); }`);
  };
  m.customProgramCacheKey = () => 'mortarPhoto';
  return m;
}
export const CONC_NOISE_GLSL = /* glsl */ `
  // the stones of the concrete aggregate: rounded grains (Voronoi cells with a dome),
  // x = height of the stone here (0 = cement paste between stones), yz = its slope
  vec2 tcMid = vec2(0.0);   // (the middle of the stone last looked up)
  vec3 tcStones(vec2 p) {
    vec2 ip = floor(p), fp = fract(p);
    float best = 8.0, br = 1.0; vec2 bc = vec2(0.0);
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = vec2(fract(sin(dot(ip + g, vec2(127.1, 311.7))) * 43758.5453), fract(sin(dot(ip + g, vec2(269.5, 183.3))) * 43758.5453));
      vec2 r = g + 0.1 + o * 0.8 - fp;
      float rad = 0.32 + 0.28 * fract(o.x * 13.7 + o.y * 7.3);
      float d = length(r) / rad;
      if (d < best) { best = d; bc = r; br = rad; }
    }
    float dome = sqrt(max(0.0, 1.0 - best * best)); tcMid = p + bc;
    vec2 grad = dome > 0.02 ? (bc / (br * br)) / dome : vec2(0.0);
    return vec3(dome, grad);
  }

  float tcSNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = fract(sin(dot(i, vec2(127.1, 311.7))) * 43758.5453);
    float b = fract(sin(dot(i + vec2(1.0, 0.0), vec2(127.1, 311.7))) * 43758.5453);
    float c = fract(sin(dot(i + vec2(0.0, 1.0), vec2(127.1, 311.7))) * 43758.5453);
    float d = fract(sin(dot(i + vec2(1.0, 1.0), vec2(127.1, 311.7))) * 43758.5453);
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }
`;
const STRATA_GLSL = CONC_NOISE_GLSL + /* glsl */ `
  vec3 tcStrata(float below, vec2 xz, float y) {
    float wob = (tcSNoise(xz * 55.0 + y * 30.0) - 0.5) * 0.35; // wavy layer boundaries
    float n = below / uLayer + wob;
    float layer = floor(n);
    float f = n - layer;
    vec3 tint = mod(layer, 2.0) < 0.5 ? vec3(1.06, 1.0, 0.9) : vec3(0.93, 0.95, 1.02);
    // (darker down to ~0.9 m; deeper — the box is 2.5 m deep — the same dense subsoil, layer on layer)
    vec3 c = pow(vec3(0.85, 0.83, 0.8), vec3(min(layer, 7.0) + 0.15 * max(0.0, layer - 7.0) / (1.0 + 0.1 * max(0.0, layer - 7.0)))) * tint;
    // a thin darker seam where one layer meets the next
    return c * (1.0 - 0.22 * (1.0 - smoothstep(0.0, 0.1, f)) * step(0.5, layer));
  }
`;

function baseUniforms(tex) {
  return {
    tConcD: { value: concTex().d }, tConcN: { value: concTex().n },
    tWall: { value: tex.wall.diff },
    uWallMean: { value: textureMean(tex.wall.diff) },
    tLoam: { value: tex.loam.diff },
    uLoamMean: { value: textureMean(tex.loam.diff) },
    uLoamScale: { value: 1 / LOAM_TILE },
    tFloor: { value: tex.ply.diff },
    uWallScale: { value: 1 / 0.16 },
    uFloorY: { value: TRAY.floor },
    tMask: { value: null },      // R chalk, G inside outline, B design depth
    uPlot: { value: new THREE.Vector4(-0.3, -0.225, 0.6, 0.45) }, // x0, z0, sizeX, sizeZ
    uSite: { value: 0 }, uGate: { value: 0 }, uHalf: { value: new THREE.Vector2(1, 1) },   // (a real site round it — backdrop.js: the ground trodden; the plot's half sizes)
    uSoilY: { value: TRAY.soil },
    uChalk: { value: 1 },
    uLevel: { value: 0 },
    uLayer: { value: 0.012 },   // thickness of one dug layer = one pass of the shovel
    uTime: { value: 0 },
    uCorner: { value: (() => { const c = innerCorner(); return new THREE.Vector4(c.cx, c.cz, c.r, 0); })() },
    uCornerSign: { value: (() => { const c = innerCorner(); return new THREE.Vector2(c.sx, c.sz); })() },
    tMat: { value: tex.matDiff },
    uClock: { value: 0 },
    uBounce: { value: new THREE.Color(0, 0, 0) },   // (the sunlit ground's light on a cast side turned from the sun: sky.js)
    uWet: { value: 0 },   // (rain: the soil wet — darker, with a sheen)
    uCure: { value: CONCRETE.cure },
    uMatScale: { value: new THREE.Vector3(1 / MATERIALS[1].tile, 1 / MATERIALS[2].tile, 1 / MATERIALS[3].tile) },
  };
}

const VERT_COMMON = `#include <common>
        attribute vec4 aSoil;
        attribute vec4 aMat;
        attribute vec4 aConc;
        attribute vec2 aExtra;
        varying vec4 vSoil;
        varying vec4 vMat;
        varying vec4 vConcV;
        varying float vLY;
        varying vec2 vExtra;
        varying vec3 vWPos;
        varying vec3 vWNrm;`;
// (the ground's photo by where a point is drawn, not by its cell: the cells under a board and by a cast side are moved onto its face, and with
// their own picture they drew the ground beside it out in streaks, a fan at a corner — the realist, 440)
const VERT_UV = `vec2 uvP = vec2(position.x, -position.z) / ${SOIL_TILE.toFixed(6)};
#define uv uvP
#include <uv_vertex>
#undef uv
`;
const VERT_PROJECT = `#include <project_vertex>
        vSoil = aSoil;
        vMat = aMat;
        vConcV = aConc; vLY = transformed.y;   // (the concrete's bottom and this point's height, in the mesh's own frame)
        vExtra = aExtra;
        vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vWNrm = normalize(mat3(modelMatrix) * objectNormal);`;

// one sampler per declaration: some mobile shader compilers choke on lists
const FRAG_DECL = `
        ${CONC_PHOTO_GLSL}
        uniform float uWet;
        uniform sampler2D tWall;
        uniform sampler2D tLoam;
        uniform sampler2D tFloor;
        uniform sampler2D tMask;
        uniform highp sampler2DArray tMat;
        uniform vec3 uMatScale;
        varying vec4 vMat;
        varying vec4 vConcV;
        varying float vLY;
        vec3 vConc;   // (the concrete here — none below its bottom: a face dug round a slab or a spill is the soil under it, not concrete to the bottom)
        varying vec2 vExtra;
        uniform float uClock;
        uniform vec3 uBounce;
        vec2 tcStoneN = vec2(0.0); float tcSl = 0.0, tcSide = 0.0, tcFix = 0.0, tcCut = 0.0;   // (tcCut: an upright cut in the ground)
        uniform float uCure;
        uniform vec4 uWallMean;
        uniform vec4 uLoamMean;
        uniform float uLoamScale;
        uniform float uWallScale;
        uniform float uFloorY;
        uniform float uChalk;
        uniform float uLevel;
        uniform float uSoilY;
        uniform float uTime;
        uniform float uLayer;
        uniform vec4 uPlot;
        uniform float uSite; uniform float uGate; uniform vec2 uHalf;
        uniform vec4 uCorner;
        uniform vec2 uCornerSign;
        varying vec4 vSoil;
        varying vec3 vWPos;
        varying vec3 vWNrm;
        float tcHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`;

// colour of the soil at this fragment, given the colour of the untouched ground (topC)
// and of the cut material (wallC)
const FRAG_SOIL = `
        vec4 vBed = max(vMat, vec4(0.0));   // (minus: over a cut's wall, terrain.js)
        float dig = smoothstep(0.0003, 0.0022, vSoil.x);
        float lse = smoothstep(0.00015, 0.0015, vSoil.y);
        vec3 cutC = wallC * vec3(0.78, 0.70, 0.62) * 0.72;          // moist fresh cut
        vec3 soilC = mix(topC.rgb, cutC * tcStrata(max(0.0, uSoilY - vWPos.y), vWPos.xz, vWPos.y), dig);
        // spoil: the same cut material, coloured like the layer it came from
        vec3 looseC = wallTopC * vec3(0.78, 0.70, 0.62) * 0.72 * tcStrata(vSoil.w, vWPos.xz, 0.0) * 1.08;
        soilC = mix(soilC, looseC, lse);
        // an upright cut (a trench's wall): moist loam as the bucket left it — lumps of 10–40 mm, slanting smooth marks 100–250 mm wide, a stone here and
        // there, the top 100–200 mm darker with a wavy edge; the photo's upright grain and level stripes read as plywood (the realist, 440)
        {
          vec3 gn = normalize(cross(dFdx(vWPos), dFdy(vWPos)));
          tcCut = smoothstep(0.6, 0.88, 1.0 - abs(gn.y)) * (1.0 - lse) * step(0.00002, vSoil.x); float stp = tcCut * dig;
          if (stp > 0.001) {
            vec2 wp = vec2(abs(gn.x) > abs(gn.z) ? vWPos.z : vWPos.x, vWPos.y) * ${MODEL_SCALE.toFixed(5)};   // (metres along the wall and up)
            float dp = uSoilY * ${MODEL_SCALE.toFixed(5)} - wp.y, n1 = tcSNoise(wp * 7.0), n2 = tcSNoise(wp * 26.0 + 5.0), n3 = tcSNoise(wp * 90.0 + 9.0);
            float mk = tcSNoise(vec2((wp.x + wp.y * 0.6 + (n1 - 0.5) * 0.1) * 6.5, wp.y * 4.5 + 3.0));
            vec3 lp = tcStones(wp * 42.0 + (n2 - 0.5) * 0.8);
            vec2 pq = wp * 11.0 + 3.0, pc = floor(pq), pr = vec2(tcHash(pc + 5.0), tcHash(pc + 9.0)), pd = pq - pc - (0.3 + 0.4 * pr);   // (a stone of 20–45 mm in one 90 mm square of six)
            vec3 cw = uWallMean.rgb * vec3(0.72, 0.72, 0.70) * 1.12;
            cw *= (0.84 + 0.32 * mk) * (0.86 + 0.28 * n2) * (0.8 + 0.4 * n3) * (0.82 + 0.36 * tcSNoise(wp * 260.0)) * mix(1.0, 0.84 + 0.24 * lp.x, smoothstep(0.35, 0.7, n1));
            float edgeT = 0.15 + (tcSNoise(vec2(wp.x * 2.6, 1.7)) - 0.5) * 0.11 + (n2 - 0.5) * 0.04;
            cw *= mix(1.0, 0.7, 1.0 - smoothstep(-0.02, 0.025, dp - edgeT)) * mix(1.0, 0.8, smoothstep(0.7, 2.2, dp));
            { float rs = 0.11 + 0.14 * pr.x, ds = length(pd * vec2(1.0, 1.25 + 0.4 * pr.y)) + (n3 - 0.5) * 0.12 + (n2 - 0.5) * 0.06; if (tcHash(pc) > 0.88) cw = mix(cw * (1.0 - 0.35 * (1.0 - smoothstep(rs, rs + 0.06, ds))), vec3(0.125, 0.105, 0.082) * (0.7 + 0.6 * n3 + 1.2 * pd.y), 0.85 * (1.0 - smoothstep(rs - 0.05, rs, ds))); }
            soilC = mix(soilC, cw, stp);
          }
        }
        // loose sand and crushed stone on top (both stone sizes share one photo)
        {
          vec2 mq = vWPos.xz;
          vec3 cS = texture(tMat, vec3(mq * uMatScale.x, 0.0)).rgb * vec3(0.595, 0.575, 0.52) * (0.95 + 0.17 * smoothstep(0.35, 0.7, tcSNoise(mq * ${(MODEL_SCALE * 1.9).toFixed(4)})));   // (brought damp; drier in patches of 0.3–0.8 m — the realist, 445)
          // granite crushed stone: medium grey (the photo is a light driveway gravel)
          vec3 c5 = texture(tMat, vec3(mq * uMatScale.y, 1.0)).rgb * vec3(0.33, 0.33, 0.34);
          vec3 c20 = texture(tMat, vec3(mq * uMatScale.z + 0.37, 1.0)).rgb * vec3(0.30, 0.295, 0.29);
          // the single stones: 5–20 mm fine and light, 20–40 mm coarse, each stone its own
          // shade, deep dark gaps between them
          if (vBed.y + vBed.z > 0.01) {
            vec2 mqs = mq * ${RESCALE.toFixed(5)};   // stones of real size at the model scale
            vec3 s5 = tcStones(mqs * 300.0), s20;
            // (each stone its own shade by its own middle, not by a square; the pattern finer than the picture's points — gone into its mean: no shimmer from afar)
            float w5 = 1.0 - smoothstep(0.35, 0.9, length(fwidth(mqs * 300.0))), w20 = 1.0 - smoothstep(0.35, 0.9, length(fwidth(mqs * 118.0)));
            c5 *= mix(0.80, mix(0.66, 1.0, smoothstep(0.0, 0.25, s5.x)) * (0.86 + 0.28 * tcHash(floor(tcMid * 4.0))), w5);
            s20 = tcStones(mqs * 118.0 + 7.0); c20 *= mix(0.80, mix(0.62, 1.0, smoothstep(0.0, 0.25, s20.x)) * (0.85 + 0.3 * tcHash(floor(tcMid * 4.0))), w20);
            tcStoneN = (s5.yz * w5 * vBed.y + s20.yz * w20 * vBed.z) / max(0.001, vBed.y + vBed.z);
          }
          float mSum = vBed.x + vBed.y + vBed.z; { float e0 = clamp(mSum, 0.0, 1.0); mSum += (tcSNoise(mq * ${(MODEL_SCALE * 16).toFixed(3)}) - 0.5) * 3.2 * e0 * (1.0 - e0); }   // (its rim ragged, not cut with scissors)
          vec3 mc = (cS * vBed.x + c5 * vBed.y + c20 * vBed.z) / max(0.001, vBed.x + vBed.y + vBed.z);
          soilC = mix(soilC, mc, smoothstep(0.0, 1.0, clamp(mSum, 0.0, 1.0)));
          // black topsoil (chernozem): fertile, moist, black with a faint warm cast — fine crumbs of it,
          // darker hollows between them, a greyer dry crumb here and there (not the brown of the dug soil)
          float blk = clamp(vBed.w, 0.0, 1.0);
          if (blk > 0.001) {
            vec2 bq = mq * ${RESCALE.toFixed(5)};
            // (crumbs of 10–25 mm, a step of 1.5 at most; dried patches of 40–150 mm over a fifth of it: the white squares read as salt — the realist, 445)
            vec3 cr = tcStones(bq * 190.0); float wb = 1.0 - smoothstep(0.35, 0.9, length(fwidth(bq * 190.0)));
            vec3 cb = mix(vec3(0.030, 0.025, 0.021), vec3(0.044, 0.038, 0.032), smoothstep(0.62, 0.8, tcSNoise(mq * ${(MODEL_SCALE * 9).toFixed(3)} + 5.0))) * mix(0.93, mix(0.72, 1.0, smoothstep(0.0, 0.3, cr.x)) * (0.9 + 0.2 * tcHash(floor(tcMid * 4.0))), wb);
            tcStoneN = mix(tcStoneN, cr.yz * wb, blk);
            soilC = mix(soilC, cb, smoothstep(0.0, 1.0, blk));
          }
        }
        // compacted (the plate, wheels, a bucket pressed on it): denser and darker, the grain pressed
        // smooth — its photo's crumbs and stones flattened toward one even tone
        {
          float cp = clamp(vExtra.y, 0.0, 1.0);
          float lum = dot(soilC, vec3(0.333));
          soilC = mix(soilC, vec3(lum) * normalize(soilC + 1e-4) * 1.732, 0.45 * cp);
          soilC = mix(soilC, mix(soilC, vec3(lum), 0.25), cp) * (1.0 - 0.22 * cp);
        }
        // concrete: wet and dark when fresh, light grey once set; trowelled = even tone
        // (a thin edge — a spill's rim — ragged in world space, not along the grid's cells: the owner saw «pixels»)
        float concEdge = 0.5 + tcSNoise(vWPos.xz * ${RESCALE.toFixed(5)} * 9.0);
        float concW = smoothstep(0.00008, 0.0006, vConc.x * concEdge);
        float cure = clamp((uClock - vConc.y) / uCure, 0.0, 1.0);
        {
          // fresh: an even, wet cement paste (only big soft patches of bleed water);
          // set: matt light grey, cloudy, with fine pores; trowelled = more even
          vec2 cq = vWPos.xz * ${RESCALE.toFixed(5)};   // real sizes of stones, pores, patches
          float big = tcSNoise(cq * 7.0) * 0.6 + tcSNoise(cq * 19.0 + 3.0) * 0.4;   // (shared noise: the light shader has no tcFbm)
          // as poured: a coarse grey mass, the stones of the aggregate showing; the
          // vibrator / rule / trowel bring the darker wet paste up and close it (vConc.z)
          float sm = vConc.z;
          // stones 5–20 mm (real) stick out of the paste as poured; the vibrator and the
          // rule sink them (the paste closes over them)
          // two sizes of aggregate (5–10 and 10–20 mm real), half-buried in the paste
          vec3 st = tcStones(cq * 240.0), st2 = tcStones(cq * 115.0 + 17.0);
          float sink = 0.45 + 0.5 * sm;
          float far1 = (1.0 - smoothstep(0.35, 0.9, length(fwidth(cq * 240.0)))), far2 = (1.0 - smoothstep(0.35, 0.9, length(fwidth(cq * 115.0))));   // (stones smaller than a pixel: their mean)
          float stone = max(smoothstep(sink, sink + 0.2, st.x) * step(0.45, tcHash(floor(cq * 240.0))) * far1,
                            smoothstep(sink + 0.05, sink + 0.25, st2.x) * step(0.55, tcHash(floor(cq * 115.0 + 17.0))) * far2);
          float shade = mix(0.5, fract(sin(dot(floor(cq * 240.0), vec2(41.3, 289.1))) * 9631.7), far1);
          vec3 paste = vec3(0.062, 0.062, 0.06) * mix(0.92, 1.05, big) * mix(1.0, 0.82, smoothstep(0.2, 1.0, sm));
          vec3 rock = vec3(0.092, 0.09, 0.086) * mix(0.8, 1.25, shade);   // stones still under a film of paste
          vec4 ph = tcPhoto(vWPos.xz);
          vec3 fresh = mix(paste, rock, stone * 0.5) * mix(1.0, ph.x, 0.35);   // (the photo's bright grains soft in the wet paste: they glittered like salt — the realist, 452)
          vec3 setC = vec3(0.19, 0.187, 0.178) * mix(0.94, 1.03, mix(big, 0.6, vConc.z * 0.6)) * mix(1.0, ph.x, 0.9) * mix(vec3(1.0), ph.yzw, 0.3);
          float pore = step(0.982, tcHash(floor(cq * 1100.0))) * (1.0 - 0.7 * vConc.z);
          setC *= 1.0 - pore * 0.35;
          // dries patchily
          vec3 cc = mix(fresh, setC, smoothstep(0.05, 1.0, cure + (big - 0.5) * 0.2));
          // a stripped side: the face cast against the boards — smooth, the joints and
          // grain of the 150 mm boards printed in it, a few blowholes
          vec3 wn = normalize(vWNrm);
          float cside = 1.0 - smoothstep(0.35, 0.7, wn.y);
          // (at a corner and along the foot the smoothed normal leans up over an upright face: a pale wedge, a white dotted line — by the
          // triangle itself there, all but its top 80–30 mm: a share of the height put a ledge along a strip 800 mm deep, 442)
          vec3 fn = normalize(cross(dFdx(vWPos), dFdy(vWPos)));
          { float up = (vLY - vConcV.w) / max(1e-5, vConcV.x);
            float flat1 = (1.0 - smoothstep(0.35, 0.7, abs(fn.y))) * smoothstep(min(0.15 * vConcV.x, ${(0.03 / MODEL_SCALE).toFixed(6)}), min(0.4 * vConcV.x, ${(0.08 / MODEL_SCALE).toFixed(6)}), vConcV.x * (1.0 - up)) * step(1e-5, vConcV.x); tcFix = max(0.0, flat1 - cside); cside += tcFix;
            tcFix = max(tcFix, flat1 * smoothstep(${(0.35 / MODEL_SCALE).toFixed(6)}, ${(0.5 / MODEL_SCALE).toFixed(6)}, vConcV.x)); }   // (a deep strip's side flat all the way down: the smoothed normal rounded it, a light band along its middle)
          if (cside > 0.001) {
            float along = (abs(fn.x) > abs(fn.z) ? vWPos.z : vWPos.x) * ${RESCALE.toFixed(5)}, wy = vWPos.y * ${RESCALE.toFixed(5)};
            float by = fract(vWPos.y / ${(0.15 / MODEL_SCALE).toFixed(6)});
            float joint = 1.0 - smoothstep(0.0, 0.035, min(by, 1.0 - by));
            float grain = tcSNoise(vec2(along * 40.0, wy * 1400.0)) * 0.6 + tcSNoise(vec2(along * 9.0, wy * 300.0)) * 0.4;
            float hole = step(0.985, tcHash(floor(vec2(along, wy) * 900.0)));
            vec3 face = mix(vec3(0.07, 0.07, 0.067), vec3(0.17, 0.168, 0.161), smoothstep(0.05, 1.0, cure)) * (0.93 + 0.12 * grain) * (1.0 - 0.28 * joint) * (1.0 - 0.45 * hole);   // (no top-view noise here: it would streak)
            cc = mix(cc, face, cside);
            tcSide = cside * concW * (1.0 - smoothstep(0.0, 0.6, vExtra.x));
          }
          // bitumen mastic brushed on (faces and top): black, a little brown where thin
          {
            float bn = tcSNoise((vWPos.xz * 400.0 + vWPos.y * 300.0) * ${RESCALE.toFixed(5)});
            vec3 bitC = vec3(0.012, 0.011, 0.01) * (0.85 + 0.3 * bn) + vec3(0.02, 0.012, 0.005) * (1.0 - smoothstep(0.4, 1.0, vExtra.x));
            cc = mix(cc, bitC, smoothstep(0.0, 0.6, vExtra.x));
          }
          // (a slope of fresh concrete: as dark and wet as the level — its low gloss mirrored the sun, it read as dry plaster; the realist, 452)
          tcSl = (1.0 - smoothstep(0.90, 0.998, wn.y)) * (1.0 - cside) * concW * (1.0 - smoothstep(0.05, 1.0, cure));
          cc *= mix(1.0, 0.72, tcSl);
          soilC = mix(soilC, cc, concW);
        }
        // the tray bottom shows through where everything has been dug out
        float bottom = (1.0 - smoothstep(uFloorY + 0.0002, uFloorY + 0.0009, vWPos.y)) * (1.0 - lse);
        soilC = mix(soilC, texture2D(tFloor, vWPos.xz * 4.0).rgb * 0.8, bottom);
        soilC *= 1.0 - 0.32 * vSoil.z;
        // setting-out: chalk line, outline regions and their design depth
        vec2 q = vWPos.xz;
        vec4 mk = texture2D(tMask, (q - uPlot.xy) / uPlot.zw);
        float grain = tcHash(floor(q * 2400.0));
        float chalk = smoothstep(0.25, 0.75, mk.r) * (1.0 - dig) * (1.0 - lse) * step(0.25, grain) * (1.0 - concW) * (1.0 - tcCut);   // chalk is on the ground, not on concrete
        soilC = mix(soilC, vec3(0.80, 0.79, 0.74), chalk * uChalk * 0.9);
        // levelling overlay inside the outlines
        if (uLevel > 0.5 && mk.g > 0.5) {
          float targetY = uSoilY - mk.b * 0.25;
          float dy = vWPos.y - targetY;
          vec3 lv = dy > 0.001 ? vec3(1.0, 0.45, 0.12) : (dy < -0.001 ? vec3(0.2, 0.45, 1.0) : vec3(0.25, 1.0, 0.35));
          float fl = fract(vWPos.y / 0.002);
          float iso = 1.0 - smoothstep(0.0, 0.08, min(fl, 1.0 - fl));
          soilC = mix(soilC, lv * 0.6, 0.35);
          soilC = mix(soilC, lv, iso * 0.6);
        }
        diffuseColor.rgb *= soilC;`;

// the soil ends at the rounded corner of the tray — cut at the very end of the
// shader, after every texture lookup
const FRAG_CORNER = `#include <dithering_fragment>
        {
          vec2 dc = (vWPos.xz - uCorner.xy) * uCornerSign;
          if (dc.x > 0.0 && dc.y > 0.0 && length(dc) > uCorner.z) discard;
        }`;

const ROUGH_TAIL = `
        roughnessFactor = mix(max(roughnessFactor, 0.94), 0.82, smoothstep(0.003, 0.02, vSoil.x)); // dry earth has no sheen
        {
          // fresh concrete has a wet sheen (glossy when trowelled), set concrete is matt
          float cw = smoothstep(0.00008, 0.0006, vConc.x * (0.5 + tcSNoise(vWPos.xz * ${RESCALE.toFixed(5)} * 9.0))), cu = clamp((uClock - vConc.y) / uCure, 0.0, 1.0);
          float wetR = mix(0.8, 0.32, vConc.z), dryR = mix(0.9, 0.72, vConc.z);   // moist and matt as poured, the worked paste glistens
          roughnessFactor = mix(roughnessFactor, mix(wetR, dryR, smoothstep(0.1, 0.8, cu)), cw);
          roughnessFactor = mix(roughnessFactor, 0.85, tcSl);
          // bitumen on a face shines
          roughnessFactor = mix(roughnessFactor, 0.28, smoothstep(0.0, 0.6, vExtra.x) * cw);
        }
        roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.78, uWet);   // (after rain: a wet sheen)`;

export function makeTerrainMaterial(tex) {
  const mat = new THREE.MeshStandardMaterial({
    map: tex.top.diff,
    normalMap: tex.top.nor,
    normalScale: new THREE.Vector2(1.7, 1.7),
    roughnessMap: tex.top.arm,
    aoMap: tex.top.arm,
    aoMapIntensity: 0.8,
    roughness: 1,
    metalness: 0,
  });
  const uniforms = { ...baseUniforms(tex), ...stochasticUniforms(tex.top.diff, tex.top.nor, tex.top.arm), tMatN: { value: tex.matNor } };
  mat.userData.uniforms = uniforms;
  const ch = stochasticChunks();
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', VERT_COMMON).replace('#include <uv_vertex>', VERT_UV).replace('#include <project_vertex>', VERT_PROJECT);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>${FRAG_DECL}\n        uniform highp sampler2DArray tMatN;${STOCHASTIC_GLSL}${STRATA_GLSL}`)
      .replace('void main() {', 'void main() {\n        vConc = vec3(vConcV.x * smoothstep(vConcV.w - 0.00025, vConcV.w + 0.00002, vLY), vConcV.yz);')
      .replace('#include <map_fragment>', `
        tcStochSetup(vMapUv);
        vec3 wn = normalize(vWNrm);
        vec4 topC = tcStoch(map, vMapUv, tcMeanMap);
        // large patches: drier / damper / more clayey ground, so the plot never looks stamped
        {
          float m1 = tcFbm(vWPos.xz * 2.6);
          float m2 = tcFbm(vWPos.xz * 0.8 + 11.0);
          float m3 = tcFbm(vWPos.xz * 9.0 + 5.0);
          topC.rgb *= mix(0.88, 1.08, m1) * mix(0.93, 1.05, m3);
          topC.rgb = mix(topC.rgb, topC.rgb * vec3(1.08, 0.97, 0.86), smoothstep(0.45, 0.75, m2));
          topC.rgb = mix(topC.rgb, vec3(dot(topC.rgb, vec3(0.33))) * vec3(0.98, 0.96, 0.93), smoothstep(0.55, 0.8, 1.0 - m2) * 0.2);
          vec3 sec = tcStoch(tLoam, vWPos.xz * uLoamScale, uLoamMean).rgb;
          topC.rgb = mix(topC.rgb, sec, smoothstep(0.55, 0.8, tcFbm(vWPos.xz * 1.7 + 23.0)) * 0.3);
          // a building site in a street (not the diorama's sand): the ground trodden and driven over — greyer, browner,
          // darker damp patches, the lorries' ruts in from the gate, the grass coming in along the fence
          if (uSite > 0.0) {
            vec2 q = vWPos.xz;
            float l = dot(topC.rgb, vec3(0.3, 0.59, 0.11));
            vec3 trod = mix(topC.rgb, l * vec3(1.02, 0.9, 0.72), 0.42) * 0.88;
            float damp = smoothstep(0.52, 0.78, tcFbm(q * 0.55 + 41.0));
            trod *= mix(1.0, 0.72, damp) * mix(0.92, 1.06, tcFbm(q * 6.0 + 3.0));
            // the ruts: two wheels 1,9 m apart, from the gate (the street side, +z) in, swinging a little, fading
            float zz = uSite > 1.5 ? uHalf.y + q.y : uHalf.y - q.y, wob = 0.035 * sin(q.y * 2.3) + 0.02 * sin(q.y * 5.1 + 1.0);
            float alongR = smoothstep(uHalf.y * 1.3, 0.0, zz) * step(0.0, zz);
            float rut = 0.0;
            for (int k = 0; k < 2; k++) { float cx = (k == 0 ? -0.091 : 0.091) + wob + (uSite > 1.5 ? uGate : 0.0); rut = max(rut, 1.0 - smoothstep(0.012, 0.024, abs(q.x - cx))); }
            trod *= 1.0 - 0.32 * rut * alongR * (0.75 + 0.5 * tcFbm(q * 14.0));
            // grass along the fence: tufts, thicker at the edge
            float edge = min(uHalf.x - abs(q.x), uHalf.y - abs(q.y));
            float gr = smoothstep(0.09, 0.0, edge + (tcFbm(q * 9.0) - 0.5) * 0.08) * smoothstep(0.35, 0.6, tcFbm(q * 22.0 + 7.0));
            trod = mix(trod, vec3(0.085, 0.12, 0.035) * (0.7 + 0.6 * tcFbm(q * 40.0)), gr * 0.85);
            topC.rgb = mix(topC.rgb, trod, min(uSite, 1.0));
          }
        }
        vec3 bw = pow(abs(wn), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);
        vec3 wallTopC = texture2D(tWall, vWPos.xz * uWallScale).rgb;
        vec3 wallC = texture2D(tWall, vWPos.zy * uWallScale).rgb * bw.x + wallTopC * bw.y + texture2D(tWall, vWPos.xy * uWallScale).rgb * bw.z;
        // softer, less saturated spade marks so the layers read
        wallC = mix(uWallMean.rgb, mix(vec3(dot(wallC, vec3(0.3333))), wallC, 0.75), 0.55);
        wallTopC = mix(uWallMean.rgb, wallTopC, 0.6);
        ${FRAG_SOIL}`)
      .replace('#include <normal_fragment_maps>', `${ch.normal}
        float steepF = smoothstep(0.25, 0.75, 1.0 - normalize(vWNrm).y);
        normal = normalize(mix(normal, normalize(vNormal) * faceDirection, clamp(vExtra.y, 0.0, 1.0) * 0.85));   // compacted: pressed flat
        normal = normalize(mix(normal, normalize(vNormal) * faceDirection, max(steepF * 0.8, smoothstep(0.0, 0.0012, vSoil.y) * 0.45)));
        if (tcCut > 0.0) normal = normalize(mix(normal, normalize(cross(dFdx(-vViewPosition), dFdy(-vViewPosition))), tcCut));   // (no top-view grain on it: it drew the wall in upright streaks)
        {
          float ms = clamp(vBed.x + vBed.y + vBed.z, 0.0, 1.0);
          vec3 n0 = texture(tMatN, vec3(vWPos.xz * uMatScale.x, 0.0)).xyz;
          vec3 n1 = texture(tMatN, vec3(vWPos.xz * uMatScale.y, 1.0)).xyz;
          vec3 n2 = texture(tMatN, vec3(vWPos.xz * uMatScale.z + 0.37, 1.0)).xyz;
          vec3 mn = (n0 * vBed.x + n1 * vBed.y + n2 * vBed.z) / max(0.001, vBed.x + vBed.y + vBed.z) * 2.0 - 1.0;
          vec3 off = (viewMatrix * vec4(mn.x, 0.0, mn.y, 0.0)).xyz;
          normal = normalize(mix(normal, normalize(normalize(vNormal) * faceDirection + off * 1.3), ms));
          { vec2 sn = clamp(tcStoneN * 0.12, vec2(-0.6), vec2(0.6)); normal = normalize(normal + (viewMatrix * vec4(-sn.x, 0.0, -sn.y, 0.0)).xyz * step(tcCut, 0.0)); }
          // concrete: its own surface instead of the soil photo — lumpy as poured, flat when trowelled
          float cw = smoothstep(0.00008, 0.0006, vConc.x * (0.5 + tcSNoise(vWPos.xz * ${RESCALE.toFixed(5)} * 9.0)));
          if (cw > 0.001) {
            // as poured: lumps and the stones of the aggregate; after vibrator and rule a
            // fine texture; trowelled almost flat
            float rough = pow(1.0 - vConc.z, 1.5);
            vec2 cq = vWPos.xz * (55.0 * ${RESCALE.toFixed(5)});
            float e = 0.3, f0 = tcFbm(cq), fx = tcFbm(cq + vec2(e, 0.0)), fz = tcFbm(cq + vec2(0.0, e));
            vec2 sq = vWPos.xz * ${RESCALE.toFixed(5)};
            vec3 st = tcStones(sq * 240.0), st2 = tcStones(sq * 115.0 + 17.0);
            float sink = 0.45 + 0.5 * vConc.z;
            float w1 = smoothstep(sink - 0.1, sink + 0.25, st.x) * step(0.45, tcHash(floor(sq * 240.0))) * (1.0 - smoothstep(0.35, 0.9, length(fwidth(sq * 240.0))));
            float w2 = smoothstep(sink - 0.05, sink + 0.3, st2.x) * step(0.55, tcHash(floor(sq * 115.0 + 17.0))) * (1.0 - smoothstep(0.35, 0.9, length(fwidth(sq * 115.0))));
            vec2 rq = vWPos.xz * (700.0 * ${RESCALE.toFixed(5)});
            float r0 = tcNoise(rq), rx = tcNoise(rq + vec2(0.4, 0.0)), rz = tcNoise(rq + vec2(0.0, 0.4));
            vec2 pn = tcPhotoN(vWPos.xz) * (0.75 - 0.45 * vConc.z);   // (the photo's relief: sharper as poured, softer worked)
            vec3 g = vec3(pn.x, 0.0, -pn.y) + vec3(f0 - fx, 0.0, f0 - fz) * rough * 0.45 - vec3(st.y, 0.0, st.z) * w1 * 0.12 - vec3(st2.y, 0.0, st2.z) * w2 * 0.06
                   + vec3(r0 - rx, 0.0, r0 - rz) * (1.0 - 0.85 * vConc.z) * 0.25 * (1.0 - smoothstep(0.35, 0.9, length(fwidth(rq))));
            vec3 cn = normalize(normalize(vNormal) * faceDirection + (viewMatrix * vec4(g, 0.0)).xyz);
            normal = normalize(mix(normal, cn, cw * smoothstep(0.35, 0.7, normalize(vWNrm).y)));   // (not on a stripped side: it would streak)
            normal = normalize(mix(normal, normalize(vNormal) * faceDirection, cw * (1.0 - smoothstep(0.35, 0.7, normalize(vWNrm).y))));   // a cast face is smooth
            if (tcFix > 0.0) normal = normalize(mix(normal, normalize(cross(dFdx(-vViewPosition), dFdy(-vViewPosition))), cw * tcFix));
          }
        }`)
      .replace('#include <aomap_fragment>', ch.ao.replace('tcStoch( aoMap, vAoMapUv, tcMeanArm )', 'mix(tcStoch( aoMap, vAoMapUv, tcMeanArm ), vec4(1.0), max(tcCut, smoothstep(0.00008, 0.0006, vConc.x)))'))
      .replace('#include <roughnessmap_fragment>', `${ch.rough}${ROUGH_TAIL}`)
      // (a cast side in the shade: lit by the sunlit ground before it — grey, not the sky's black-blue; the realist, 439. Down a trench less)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        reflectedLight.directSpecular *= mix(1.0, 0.35, tcSl); reflectedLight.indirectSpecular *= mix(1.0, 0.35, tcSl);
        { float shade = 1.0 - smoothstep(0.02, 0.25, dot(reflectedLight.directDiffuse, vec3(0.333)) / max(1e-4, dot(diffuseColor.rgb, vec3(0.333))));
          reflectedLight.indirectDiffuse += diffuseColor.rgb * uBounce * tcSide * shade * smoothstep(${(TRAY.soil - 0.096).toFixed(4)}, ${TRAY.soil.toFixed(4)}, vWPos.y); }`)
      .replace('#include <dithering_fragment>', FRAG_CORNER);
  };
  mat.customProgramCacheKey = () => 'tc-terrain-28';
  return mat;
}

// Light variant: the same soil colouring with plain texture lookups (no
// stochastic tiling, no extra normal tricks). Used when a device cannot build
// the full shader.
export function makeLightTerrainMaterial(tex) {
  const mat = new THREE.MeshStandardMaterial({ map: tex.top.diff, normalMap: tex.top.nor, roughness: 1, metalness: 0 });
  const uniforms = baseUniforms(tex);
  mat.userData.uniforms = uniforms;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', VERT_COMMON).replace('#include <uv_vertex>', VERT_UV).replace('#include <project_vertex>', VERT_PROJECT);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>${FRAG_DECL}${STRATA_GLSL}`)
      .replace('void main() {', 'void main() {\n        vConc = vec3(vConcV.x * smoothstep(vConcV.w - 0.00025, vConcV.w + 0.00002, vLY), vConcV.yz);')
      .replace('#include <map_fragment>', `
        vec4 topC = texture2D(map, vMapUv);
        vec3 wallTopC = mix(uWallMean.rgb, texture2D(tWall, vWPos.xz * uWallScale).rgb, 0.6);
        vec3 wallC = mix(uWallMean.rgb, texture2D(tWall, vec2(vWPos.x + vWPos.z, vWPos.y) * uWallScale).rgb, 0.5);
        wallC = mix(wallC, wallTopC, smoothstep(0.4, 0.8, normalize(vWNrm).y));
        ${FRAG_SOIL}`)
      // (a cast side in the shade: lit by the sunlit ground before it — grey, not the sky's black-blue; the realist, 439. Down a trench less)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        reflectedLight.directSpecular *= mix(1.0, 0.35, tcSl); reflectedLight.indirectSpecular *= mix(1.0, 0.35, tcSl);
        { float shade = 1.0 - smoothstep(0.02, 0.25, dot(reflectedLight.directDiffuse, vec3(0.333)) / max(1e-4, dot(diffuseColor.rgb, vec3(0.333))));
          reflectedLight.indirectDiffuse += diffuseColor.rgb * uBounce * tcSide * shade * smoothstep(${(TRAY.soil - 0.096).toFixed(4)}, ${TRAY.soil.toFixed(4)}, vWPos.y); }`)
      .replace('#include <dithering_fragment>', FRAG_CORNER);
  };
  mat.customProgramCacheKey = () => 'tc-terrain-light-19';
  return mat;
}

// Last resort: no custom shader at all.
export function makeFallbackTerrainMaterial(tex) {
  return new THREE.MeshStandardMaterial({ map: tex.top.diff, normalMap: tex.top.nor, roughnessMap: tex.top.arm, roughness: 1, metalness: 0 });
}

// Concrete cast in place outside the terrain (the channels of the U-blocks): the same
// colour and texture as the concrete of the foundation — fresh: dark wet paste with the
// stones of the aggregate showing; set: matt light grey, cloudy, fine pores; wet sheen
// while fresh. Per vertex: aPour — when it was poured (clock), uClock / uCure shared.
// steel: precast in a steel mould (a lintel) — the sides smooth, no boards printed in them
export function makeCastConcreteMaterial(uniforms, { steel = false } = {}) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, side: THREE.DoubleSide, vertexColors: true });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms, { tConcD: { value: concTex().d }, tConcN: { value: concTex().n } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aPour;\nattribute float aSm;\nvarying float vPour;\nvarying float vSm;\nvarying vec3 vCWPos;\nvarying vec3 vCWNrm;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvPour = aPour;\nvSm = aSm;\n#ifdef USE_INSTANCING\nvCWPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;\nvCWNrm = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);\n#else\nvCWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvCWNrm = normalize(mat3(modelMatrix) * objectNormal);\n#endif');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        ${CONC_PHOTO_GLSL}
        uniform float uClock;
        uniform float uCure;
        varying float vPour;
        varying float vSm;
        varying vec3 vCWPos;
        varying vec3 vCWNrm;
        float tcUnder = 0.0;
        float tcSl = 0.0;
        float tcHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        ${CONC_NOISE_GLSL}
        #define TCFB(p) (tcSNoise(p) * 0.5 + tcSNoise((p) * 2.13 + 5.0) * 0.3 + tcSNoise((p) * 4.7 + 9.0) * 0.2)
        // the concrete of the foundation over a plane (p: model units on it — the top: x, z;
        // a side: along it, y): fresh — dark wet paste, the stones of the aggregate showing;
        // set — matt light grey, cloudy, small pores; sm — how much it was worked
        vec3 tcConcCol(vec2 p, float sm, float cure) {
          vec2 cq = p * ${RESCALE.toFixed(5)};
          float big = tcSNoise(cq * 7.0) * 0.6 + tcSNoise(cq * 19.0 + 3.0) * 0.4;
          vec3 st = tcStones(cq * 240.0), st2 = tcStones(cq * 115.0 + 17.0);
          float sink = 0.45 + 0.5 * sm;
          float far1 = (1.0 - smoothstep(0.35, 0.9, length(fwidth(cq * 240.0)))), far2 = (1.0 - smoothstep(0.35, 0.9, length(fwidth(cq * 115.0))));   // (stones smaller than a pixel: their mean)
          float stone = max(smoothstep(sink, sink + 0.2, st.x) * step(0.45, tcHash(floor(cq * 240.0))) * far1,
                            smoothstep(sink + 0.05, sink + 0.25, st2.x) * step(0.55, tcHash(floor(cq * 115.0 + 17.0))) * far2);
          float shade = mix(0.5, fract(sin(dot(floor(cq * 240.0), vec2(41.3, 289.1))) * 9631.7), far1);
          vec3 paste = vec3(0.062, 0.062, 0.06) * mix(0.92, 1.05, big) * mix(1.0, 0.82, smoothstep(0.2, 1.0, sm));
          vec3 rock = vec3(0.092, 0.09, 0.086) * mix(0.8, 1.25, shade);
          vec4 ph = tcPhoto(p);
          vec3 fresh = mix(paste, rock, stone * 0.5) * mix(1.0, ph.x, 0.35);   // (fresh: a dark wet paste, its grain soft — the realist saw a «white glittering heap»: the photo's bright grains)
          vec3 setC = vec3(0.19, 0.187, 0.178) * mix(0.94, 1.03, mix(big, 0.6, sm * 0.6)) * mix(1.0, ph.x, 0.9) * mix(vec3(1.0), ph.yzw, 0.3);
          float pore = step(0.982, tcHash(floor(cq * 1100.0))) * (1.0 - 0.7 * sm);
          setC *= 1.0 - pore * 0.35;
          return mix(fresh, setC, smoothstep(0.05, 1.0, cure + (big - 0.5) * 0.2));
        }
        // its relief: the lumps as poured, the stones, the fine grit (d/dp of a height)
        vec2 tcConcGrad(vec2 p, float sm) {
          float rough = pow(1.0 - sm, 1.5);
          vec2 cq = p * (55.0 * ${RESCALE.toFixed(5)});
          float e = 0.3, f0 = TCFB(cq), fx = TCFB(cq + vec2(e, 0.0)), fz = TCFB(cq + vec2(0.0, e));
          vec2 sq = p * ${RESCALE.toFixed(5)};
          vec3 st = tcStones(sq * 240.0), st2 = tcStones(sq * 115.0 + 17.0);
          float sink = 0.45 + 0.5 * sm;
          float w1 = smoothstep(sink - 0.1, sink + 0.25, st.x) * step(0.45, tcHash(floor(sq * 240.0)));
          float w2 = smoothstep(sink - 0.05, sink + 0.3, st2.x) * step(0.55, tcHash(floor(sq * 115.0 + 17.0)));
          vec2 rq = p * (700.0 * ${RESCALE.toFixed(5)});
          float r0 = tcSNoise(rq), rx = tcSNoise(rq + vec2(0.4, 0.0)), rz = tcSNoise(rq + vec2(0.0, 0.4));
          return tcPhotoN(p) * vec2(1.0, -1.0) * (0.75 - 0.45 * sm) + vec2(f0 - fx, f0 - fz) * rough * 0.8 - st.yz * w1 * 0.12 - st2.yz * w2 * 0.06 + vec2(r0 - rx, r0 - rz) * (1.0 - 0.85 * sm) * 0.25 * (1.0 - smoothstep(0.35, 0.9, length(fwidth(rq))));
        }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float cure = clamp((uClock - vPour) / uCure, 0.0, 1.0);
        {
          vec3 wn = normalize(vCWNrm);
          float cside = 1.0 - smoothstep(0.35, 0.7, abs(wn.y));
          vec3 cc = tcConcCol(vCWPos.xz, vSm, cure);
          // a side (against the boards / the mould): the same concrete over its plane${steel ? '' : ', the joints of the 150 mm boards printed faintly'}
          if (cside > 0.001) {
            float along = abs(wn.x) > abs(wn.z) ? vCWPos.z : vCWPos.x;
            float by = fract(vCWPos.y / ${(0.15 / MODEL_SCALE).toFixed(6)});
            float joint = ${steel ? '0.0' : '1.0 - smoothstep(0.0, 0.035, min(by, 1.0 - by))'};
            cc = mix(cc, tcConcCol(vec2(along, vCWPos.y) + 3.7, vSm, cure) * (1.0 - 0.12 * joint), cside);
          }
          // the soffit: the warm light the sand throws up on it read as wood — the light on it made less coloured (below), the concrete's
          // own colour kept (the realist: fix it in the light, not with a blue tint)
          tcUnder = ${steel ? '0.0' : 'smoothstep(0.6, 0.85, -wn.y)'};
          // (the soffit cast on shuttering plywood — the realist: smooth, even light grey, each sheet 1220 × 2440 a little its own shade,
          // the joints printed as thin lines, a few pores; never the top's coarse grain)
          if (tcUnder > 0.001) {
            vec2 sq = vCWPos.xz / vec2(${(1.22 / MODEL_SCALE).toFixed(6)}, ${(2.44 / MODEL_SCALE).toFixed(6)}), fq = fract(sq), cell = floor(sq);
            float jx = min(fq.x, 1.0 - fq.x) * ${(1220 / 2).toFixed(1)}, jz = min(fq.y, 1.0 - fq.y) * ${(2440 / 2).toFixed(1)};   // (mm to the joint)
            float joint = 1.0 - smoothstep(2.0, 6.0, min(jx, jz));   // (a few mm: read at the camera distance)
            float shade = 0.95 + 0.08 * tcHash(cell + 5.3), pore = step(0.993, tcHash(floor(vCWPos.xz * ${(MODEL_SCALE / 0.004).toFixed(1)})));
            vec3 sm = tcConcCol(vCWPos.xz * 0.15 + 11.0, 1.0, cure) * shade * (1.0 - 0.18 * joint) * (1.0 - 0.35 * pore);
            cc = mix(cc, sm, tcUnder);
          }
          tcSl = (1.0 - smoothstep(0.90, 0.998, wn.y)) * step(0.0, wn.y) * (1.0 - cside) * (1.0 - smoothstep(0.05, 1.0, cure));
          cc *= mix(1.0, 0.72, tcSl);
          diffuseColor.rgb *= cc * vColor;
        }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec3 wn = normalize(vCWNrm);
          float up = smoothstep(0.35, 0.7, abs(wn.y));
          vec3 g;   // (a side: a cast face, smoother than a top)
          if (up > 0.5) { vec2 d = tcConcGrad(vCWPos.xz, ${steel ? 'vSm' : 'wn.y < -0.6 ? 1.0 : vSm'}) * ${steel ? '1.0' : '(wn.y < -0.6 ? 0.15 : 1.0)'}; g = vec3(d.x, 0.0, d.y); }   // (a soffit: plywood-smooth)
          else { vec3 ta = abs(wn.x) > abs(wn.z) ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0); vec2 d = tcConcGrad(vec2(dot(vCWPos, ta), vCWPos.y) + 3.7, max(vSm, 0.6)); g = ta * d.x + vec3(0.0, 1.0, 0.0) * d.y; }
          normal = normalize(normal + (viewMatrix * vec4(g, 0.0)).xyz);
        }`)
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        // (a soffit lit from below by the warm sand: its light less coloured — grey concrete, not wood)
        if (tcUnder > 0.001) { float ly = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722)); gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(ly) * 1.04, 0.5 * tcUnder); }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(mix(0.88, 0.72, vSm), mix(0.9, 0.72, vSm), smoothstep(0.1, 0.8, cure));   // (fresh and heaped: matt — no sky in it; worked: a satin sheen)
        roughnessFactor = mix(roughnessFactor, 0.85, tcSl);`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        reflectedLight.directSpecular *= mix(1.0, 0.35, tcSl); reflectedLight.indirectSpecular *= mix(1.0, 0.35, tcSl);`);
  };
  m.customProgramCacheKey = () => 'tc-cast-concrete-2' + (steel ? '-steel' : '');
  return m;
}

// What a bucket or a truck's body carries, drawn with the ground's own photos: the dug soil (the
// spoil's colour), sand, the two crushed stones — mixed as they are in it (`setMix([soil, sand,
// g5, g20])`). The photos are laid in the mesh's own frame at their real size (`objScale`: the
// mesh's scale in model units), so they ride with it. Shares the ground material's textures.
export function makeLoadMaterial(ground) {
  const gu = ground?.userData?.uniforms;
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 });
  // (a fifth share, black topsoil: the dug soil's photo taken almost to black, as on the ground)
  if (!gu?.tWall || !gu?.tMat) { m.setMix = (w) => { const b = w[4] || 0, t = w[0] + w[1] + w[2] + w[3] + b || 1; m.color.setRGB((0.44 * w[0] + 0.79 * w[1] + 0.64 * w[2] + 0.53 * w[3] + 0.12 * b) / t, (0.32 * w[0] + 0.64 * w[1] + 0.64 * w[2] + 0.52 * w[3] + 0.1 * b) / t, (0.22 * w[0] + 0.42 * w[1] + 0.62 * w[2] + 0.5 * w[3] + 0.09 * b) / t); }; m.objScale = new THREE.Vector3(); return m; }
  const u = { uW: { value: new THREE.Vector4(1, 0, 0, 0) }, uB: { value: 0 }, uObjScale: { value: new THREE.Vector3(1, 1, 1) } };
  m.setMix = (w) => { u.uW.value.set(w[0], w[1], w[2], w[3]); u.uB.value = w[4] || 0; };
  m.objScale = u.uObjScale.value;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u, { tWall: gu.tWall, uWallScale: gu.uWallScale, uWallMean: gu.uWallMean, tMat: gu.tMat, uMatScale: gu.uMatScale });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n        uniform vec3 uObjScale;\n        varying vec3 vObj;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n        vObj = position * uObjScale;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D tWall; uniform float uWallScale; uniform vec4 uWallMean;
        uniform highp sampler2DArray tMat; uniform vec3 uMatScale; uniform vec4 uW; uniform float uB;
        varying vec3 vObj;`)
      .replace('#include <map_fragment>', `
        {
          vec2 q = vObj.xz;
          vec3 cSoil = mix(uWallMean.rgb, texture2D(tWall, q * uWallScale).rgb, 0.6) * vec3(0.78, 0.70, 0.62) * 0.78;
          vec3 cS = texture(tMat, vec3(q * uMatScale.x, 0.0)).rgb * vec3(0.46, 0.34, 0.215);   // (dug, wet sand: ~sRGB 160/130/92, darker than a dry face — it read as flour, ~230/212/175: the realist, 2026-12-09)
          vec3 c5 = texture(tMat, vec3(q * uMatScale.y, 1.0)).rgb * vec3(0.33, 0.33, 0.34);
          vec3 c20 = texture(tMat, vec3(q * uMatScale.z + 0.37, 1.0)).rgb * vec3(0.30, 0.295, 0.29);
          vec3 cB = cSoil * vec3(0.26, 0.24, 0.23);
          diffuseColor.rgb = (cSoil * uW.x + cS * uW.y + c5 * uW.z + c20 * uW.w + cB * uB) / max(1e-4, uW.x + uW.y + uW.z + uW.w + uB);
        }`);
  };
  return m;
}
