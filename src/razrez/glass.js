import * as THREE from 'three';

// The dew on the glass's room face (the realist 2026-12-16; docs/ideas/razrez.md): not a matt mask but a film in front of the pane,
// driven by the glass's temperature. −20 °C outside, +22 °C / 40 % in the room — the dew point +7,8 °C. The pane (4-10-4-10-4) without
// the warm air on it: top +11, middle +7,5, bottom +3,5, its edge by the spacer +1,6, the bottom corners −1,3…+0,4 → wet up to ~55–60 %
// from below, its border a «smile» (the sides colder), ice in the bottom corners. Stages: haze (10–50 µm) → drops-lenses 0,1–3 mm (two
// sizes) → at 3–5 mm they run, in jerks, leaving a clear track → water on the bead → on the sill. With the grille: bottom +19…+21,
// middle +17, top +14, the edge +10…+12 — it dries from the bottom middle up, then the side strips, the top corners last; the drops shrink
// where they sit.
const TD = 7.8;
const VS = `varying vec2 vP; varying vec3 vV; uniform vec2 uSize;
void main() { vP = uv * uSize; vec4 w = modelMatrix * vec4(position, 1.0); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }`;
const FS = `precision highp float;
varying vec2 vP; varying vec3 vV;
uniform vec2 uSize; uniform float uTh, uAge, uDry, uIce, uSeed; uniform vec3 uFog, uSpec, uLD; uniform float uFogA;
uniform vec4 uTr[24];      // the runs: x, the top of the track, its head now, its width (m)
uniform float uTrA[24];    // how far each track has fogged over again (0 clear … 1 gone)
uniform float uTrB[24];    // how much its big drops are still kept off the track (1 … 0 as they grow again)
float h21(vec2 p) { p = fract(p * vec2(233.34, 851.73) + uSeed); p += dot(p, p + 23.45); return fract(p.x * p.y); }
vec2 h22(vec2 p) { float a = h21(p); return vec2(a, h21(p + a + 17.1)); }
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
// the glass's temperature at p (m from its bottom-left), wrong take
float temp(vec2 p) { float v = clamp(p.y / uSize.y, 0.0, 1.0);
  float tc = 3.5 + 8.6 * v - 1.1 * v * v;
  float dx = min(p.x, uSize.x - p.x), dy = min(p.y, uSize.y - p.y);
  float e = exp(-dx / 0.03) + exp(-dy / 0.035) * (p.y < uSize.y * 0.5 ? 1.0 : 0.6);
  return tc - 2.0 * (1.0 - 0.7 * v) * e + (vnoise(p * 9.0) - 0.5) * 0.5; }
// the order it dries in with the grille over the radiator, ~240 mm from the glass (the realist 2026-12-16): the jet clings to the glass
// 0,3–0,6 m up — the band at 25–45 % of the height dries first, then up; the bottom 80 mm in the jet's shade later (0,6–0,8); the
// bottom corners last (0,85–1)
float dryOrder(vec2 p) { float v = clamp(p.y / uSize.y, 0.0, 1.0); float dx = min(p.x, uSize.x - p.x), dyb = p.y;
  float o = v >= 0.35 ? 0.05 + 0.45 * (v - 0.35) / 0.65 : 0.05 + 0.5 * (0.35 - v) / 0.35;
  if (dyb < 0.08) o = max(o, 0.6 + 0.2 * (1.0 - dyb / 0.08));
  o += 0.25 * exp(-dx / 0.05);
  o = max(o, 0.85 + 0.15 * exp(-length(vec2(dx, dyb)) / 0.03) * step(dyb, 0.1));
  return clamp(o + (vnoise(p * 14.0) - 0.5) * 0.05, 0.0, 1.0); }
// one layer of drops: cells of size c; a drop of radius ~r·c in some. Returns (coverage, rim, highlight, its ring — 1,4 R round it)
// (the realist: a drop is a lens — a narrow dark edge 12–18 % of its radius, a light crescent in its lower inside third, a spark;
// the big ones a little taller than wide, their centre low)
vec4 drops(vec2 p, float c, float r, float fill, float aa, float sizeA, float sizeB) {
  vec2 g = p / c, i = floor(g); vec4 o = vec4(0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 k = i + vec2(x, y), h = h22(k);
    if (h21(k + 3.7) > fill) continue;
    float rr = r * (sizeA + sizeB * h.y * h.y); vec2 d = (g - k - h) / rr; d.y = d.y * 0.85 + 0.1; float q = length(d);
    o.w = max(o.w, 1.0 - smoothstep(1.0, 1.4, q));
    float m = 1.0 - smoothstep(1.0 - aa / rr, 1.0 + aa / rr, q);
    if (m <= 0.0) continue;
    vec3 n = normalize(vec3(d * 0.9, sqrt(max(0.0, 1.0 - q * q)) + 0.15));
    float sp = pow(max(dot(n, uLD), 0.0), 40.0);
    float crescent = smoothstep(-0.25, -0.6, d.y) * (1.0 - smoothstep(0.75, 0.95, q));
    o.xyz = max(o.xyz, vec3(m, m * smoothstep(0.84, 1.0, q), m * sp));
    o.w = max(o.w, crescent * m * 2.0 + 0.0); }
  return o; }
void main() {
  vec2 p = vP;
  float T = temp(p);
  // the wet area: below the threshold the dew has reached (it creeps up from the cold corners as uTh rises to the dew point)
  float amt = clamp((uTh - T) / 3.0, 0.0, 1.0);
  float wet = smoothstep(-0.25, 0.35, uTh - T);
  // (1 still wet … 0 dried: a place dries once the drying has passed its turn)
  float dry = uDry <= 0.0 ? 1.0 : smoothstep(uDry * 1.08 - 0.04, uDry * 1.08 + 0.04, dryOrder(p));
  float aa = fwidth(p.x) * 1.2;
  float shrink = dry;   // (they shrink where they sit as it dries)
  // the runs: a clear track from where the drop started down to its head; the head a big drop; old tracks kept free of big drops a while
  float track = 0.0, head = 0.0, hsp = 0.0, noLens = 0.0;
  for (int k = 0; k < 24; k++) { vec4 t = uTr[k]; if (t.w <= 0.0) continue;
    if (abs(p.x - t.x) > 0.008) continue;
    float wob = sin(p.y * 61.0 + t.x * 300.0) * 0.0012 + sin(p.y * 17.0 + t.x * 90.0) * 0.002;
    float dx = abs(p.x - t.x - wob);
    float inTr = (1.0 - smoothstep(t.w * 0.5 - aa, t.w * 0.5 + aa, dx)) * step(t.z, p.y) * step(p.y, t.y);
    track = max(track, inTr * (1.0 - uTrA[k]));
    noLens = max(noLens, inTr * uTrB[k]);
    vec2 hd = (p - vec2(t.x + wob, t.z)) / vec2(t.w * 0.75, t.w * 0.95); float q = length(hd);
    float hm = (1.0 - smoothstep(1.0 - aa / t.w, 1.0 + aa / t.w, q)) * step(t.z, t.y - 0.001);
    if (hm > head) { head = hm; hsp = pow(max(dot(normalize(vec3(hd * 0.9, sqrt(max(0.0, 1.0 - q * q)) + 0.15)), uLD), 0.0), 40.0); } }
  track *= dry;
  // three sizes of drops (the realist: 0,1–4 mm, the small ones many times more; a free ring round each big one):
  // big — 3,5 mm cells, radius ≤ 2,1 mm; middle — 2,3 mm cells, 0,4–1 mm; small — 1,6 mm cells, ≤ 0,3 mm, gone in the big ones' rings
  float bigFill = 0.6 * smoothstep(0.1, 0.5, uAge) * (1.0 - noLens);
  vec4 d2 = drops(p + 0.37, 0.0035, (0.3 + 0.3 * uAge * amt) * shrink, bigFill, aa / 0.0035, 0.35, 0.65);
  vec4 d3 = drops(p + 0.71, 0.0023, 0.3 * shrink, 0.5 * smoothstep(0.05, 0.3, uAge), aa / 0.0023, 0.55, 0.9);
  vec4 d1 = drops(p, 0.0016, 0.2 * shrink, 0.85, aa / 0.0016, 0.5, 0.8);
  d1.xyz *= 1.0 - d2.w; d3.xyz *= 1.0 - d2.w * 0.7;
  // (seen from afar a drop is less than a pixel: then it is just the haze's grain — fade the drops by the pixel's size)
  float far1 = smoothstep(0.0012, 0.0004, aa), far2 = smoothstep(0.004, 0.0012, aa), far3 = smoothstep(0.003, 0.001, aa);
  // the haze: fine dew scattering the light — the view behind it 20–40 % of its contrast where wet
  float haze = wet * dry * (1.0 - track) * uFogA * (0.82 + 0.18 * vnoise(p * 140.0));
  // (inside a drop the haze is gone: a lens — the view behind it clearer, a narrow dark edge, a light crescent low inside, a spark)
  float lens = max(max(d2.x * far2, d3.x * far3 * 0.8), head);
  float a = haze * (1.0 - 0.8 * lens * wet);
  vec3 col = uFog;
  float rim = max(d2.y * far2, d3.y * far3) * wet * dry;
  col = mix(col, uFog * 0.85, rim * 0.6);
  float cres = (d2.w * far2) * wet * dry * 0.25;
  float sp = (d2.z * far2 + d3.z * far3 * 0.7 + d1.z * far1 * 0.4) * wet * dry + hsp * head;
  a = max(a, rim * 0.15 + lens * wet * dry * 0.12) + sp * 0.75 + cres * 0.3;
  col += uSpec * sp + uFog * cres;
  // the ice in the bottom corners (the realist: a wedge 25–40 mm with a bulging arc, a strip 3–6 mm along the bottom 60–120 mm out;
  // matt white at heart, a grainy needle edge 2–3 mm, a rim of clear water 2–4 mm round it). uIce — its size 0…1: it grows from the
  // corner, and melts back into it
  if (uIce > 0.0) { float best = 0.0, waterR = 0.0;
    for (int c = 0; c < 2; c++) { float dx = c == 0 ? p.x : uSize.x - p.x, dy = p.y;
      float n = vnoise(p * 700.0) * 0.6 + vnoise(p * 2400.0) * 0.4;
      float r = length(vec2(dx, dy * 1.1)), R = 0.04 * uIce * (0.9 + 0.2 * vnoise(p * 60.0));
      float wedge = R - r, strip = min(0.0045 * uIce - dy, 0.1 * uIce - dx);
      float e = max(wedge, strip) + (n - 0.5) * 0.003;   // (>0 inside; the needles roughen its edge)
      best = max(best, smoothstep(-0.0005, 0.0015, e));
      waterR = max(waterR, smoothstep(-0.004, -0.0015, e) * (1.0 - smoothstep(-0.0012, 0.0, e))); }
    float iceLit = 0.55 + 0.45 * length(uFog) / 1.7;
    float fern = smoothstep(0.55, 0.75, vnoise(p * vec2(900.0, 300.0)) * 0.6 + vnoise(p * 3000.0) * 0.4);   // (frost's feathery grain)
    vec3 iceC = mix(vec3(0.80, 0.85, 0.92), vec3(0.98, 0.99, 1.0), 0.45 + 0.55 * fern) * iceLit;
    col = mix(col, iceC, best); a = max(a, best * (0.85 + 0.1 * vnoise(p * 1800.0)));
    // (its water: a clear lens, its spark)
    a = mix(a, 0.12, waterR * (1.0 - best)); col += uSpec * waterR * 0.5; }
  gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
  if (gl_FragColor.a < 0.003) discard;
}`;

// a seeded random
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

export function buildGlass(scene, rects) {
  const panes = rects.map((r, i) => {
    const w = r.x1 - r.x0, h = r.y1 - r.y0;
    const tr = []; for (let k = 0; k < 24; k++) tr.push(new THREE.Vector4(0, 0, 0, 0));
    const m = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false,
      uniforms: { uSize: { value: new THREE.Vector2(w, h) }, uTh: { value: -3 }, uAge: { value: 0 }, uDry: { value: 0 }, uIce: { value: 0 }, uSeed: { value: 0.137 + i * 0.31 },
        uFog: { value: new THREE.Color(0.86, 0.88, 0.9) }, uSpec: { value: new THREE.Color(1, 1, 1) }, uFogA: { value: 0.7 }, uTr: { value: tr }, uTrA: { value: new Array(24).fill(0) }, uTrB: { value: new Array(24).fill(0) }, uLD: { value: new THREE.Vector3(-0.35, 0.55, 0.75).normalize() } } });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); mesh.position.set((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, r.z + 0.0006); mesh.renderOrder = 3;
    scene.add(mesh);
    // the runs on this pane (the realist): drops set off at 3–5 mm and slide in 3–6 jerks, ≤ 0,9 m/s (≤ 30 mm a frame), all the night and
    // the month long — in the film's seconds (each from its start), at least 2 a second; 30 % of them down an older track (±2 mm)
    const R = rng(911 + i * 77), runs = [];
    for (let k = 0; k < 44; k++) { const old = runs.length && R() < 0.3 ? runs[Math.floor(R() * runs.length)] : null;
      const x = old ? old.x + (R() - 0.5) * 0.004 : 0.03 + (w - 0.06) * R(), y0 = h * (0.12 + 0.36 * Math.pow(R(), 0.8));
      runs.push({ x, y0, u: (k + R()) / 44, wd: 0.0035 + 0.0025 * R(), dur: Math.max(0.6 + 0.9 * R(), y0 / 0.6), jerks: 3 + Math.floor(R() * 4) }); }
    return { mesh, m, w, h, runs };
  });
  // the state: th — the dew's threshold (°C; it rises to the dew point as the night goes), age 0…1 (the drops' growth), dry 0…1,
  // ice 0…1, t — the film's seconds (the runs move in them), runAge — the dew's age in the same units as each run's `at`;
  // fog/spec — the haze's colour lit (the day's light from behind; at night the room's lamp)
  function set({ wetness = 0, age = 0, dry = 0, ice = 0, t = 0, fog, fogA = 0.7, light, runs: win = [6.6, 10.6] }) {
    const th = -3 + (TD + 3) * Math.min(1, wetness);
    for (const P of panes) { const u = P.m.uniforms; u.uTh.value = th; u.uAge.value = age; u.uDry.value = dry; u.uIce.value = ice; if (fog) u.uFog.value.copy(fog); u.uFogA.value = fogA;
      if (light) u.uLD.value.copy(light);
      // the freshest 24 runs alive now (started, not yet fogged over and grown back); a run's head: down in jerks, each moving 70 % of its step
      for (const r of P.runs) r.ts = win[0] + (win[1] - win[0]) * r.u;   // (when each sets off: spread over the film's wet stretch)
      const live = dry > 0 || wetness < 0.3 ? [] : P.runs.filter((r) => t >= r.ts && t < r.ts + r.dur + 3.5).sort((a, b) => b.ts - a.ts).slice(0, 24);
      let n = 0;
      for (const r of live) { const k = Math.min(1, (t - r.ts) / r.dur), q = k * r.jerks, j = Math.floor(q), f = q - j, e = Math.min(1, (j + Math.min(1, f / 0.7)) / r.jerks);
        u.uTr.value[n].set(r.x, r.y0, Math.max(0, r.y0 * (1 - e)), r.wd);
        const after = t - r.ts - r.dur;   // (the track fogs over in 1–1,5 s; its big drops come back 2–3 s later)
        u.uTrA.value[n] = Math.min(1, Math.max(0, after / 1.2)); u.uTrB.value[n] = 1 - Math.min(1, Math.max(0, (after - 1.2) / 2.3));
        n++; }
      for (; n < 24; n++) u.uTr.value[n].set(0, 0, 0, 0); }
  }
  return { panes, set };
}
