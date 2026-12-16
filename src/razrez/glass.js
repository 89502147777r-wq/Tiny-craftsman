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
uniform vec2 uSize; uniform float uTh, uAge, uDry, uIce, uSeed; uniform vec3 uFog, uSpec; uniform float uFogA;
uniform vec4 uTr[24];      // the runs: x, the top of the track, its head now, its width (m)
uniform float uTrA[24];    // how far each track has fogged over again (0 clear … 1 gone)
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
// the order it dries in with the grille: warmest first (the bottom middle), the top corners last — 0 … 1
float dryOrder(vec2 p) { float v = clamp(p.y / uSize.y, 0.0, 1.0); float dx = min(p.x, uSize.x - p.x), dy = min(p.y, uSize.y - p.y);
  float tr = 20.0 - 6.0 * v - 8.0 * (exp(-dx / 0.05) + 0.6 * exp(-dy / 0.05));
  return clamp((21.0 - tr) / 12.0 + (vnoise(p * 14.0) - 0.5) * 0.06, 0.0, 1.0); }
// one layer of drops: cells of size c; a drop of radius ~r·c in some of them. Returns (coverage, rim, highlight)
vec3 drops(vec2 p, float c, float r, float fill, float aa) {
  vec2 g = p / c, i = floor(g); vec3 o = vec3(0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 k = i + vec2(x, y), h = h22(k);
    if (h21(k + 3.7) > fill) continue;
    float rr = r * (0.3 + 1.1 * h.y * h.y * h.y); vec2 d = (g - k - h) / rr; float q = length(d);
    float m = 1.0 - smoothstep(1.0 - aa / rr, 1.0 + aa / rr, q);
    if (m <= 0.0) continue;
    vec3 n = normalize(vec3(d * 0.9, sqrt(max(0.0, 1.0 - q * q)) + 0.15));
    float sp = pow(max(dot(n, normalize(vec3(-0.35, 0.55, 0.75))), 0.0), 36.0);
    o = max(o, vec3(m, m * smoothstep(0.78, 1.0, q) * (0.55 + 0.45 * clamp(-d.y, 0.0, 1.0)), m * sp)); }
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
  // the drops grow with the dew's age and the cold: small ones everywhere wet (0,1–0,5 mm), big lenses (1–3 mm) where colder and older
  float s1 = 0.0006 + 0.0006 * uAge, s2 = 0.0016 + 0.0026 * uAge * amt;
  float shrink = dry;   // (they shrink where they sit as it dries)
  vec3 d1 = drops(p, 0.0016, 0.42 * shrink, 0.85, aa / 0.0016);
  vec3 d2 = drops(p + 0.37, 0.0045, (0.3 + 0.36 * uAge * amt) * shrink, 0.62 * smoothstep(0.1, 0.5, uAge), aa / 0.0045);
  // (seen from afar a drop is less than a pixel: then it is just the haze's grain — fade the drops by the pixel's size)
  float far1 = smoothstep(0.0012, 0.0004, aa), far2 = smoothstep(0.004, 0.0012, aa);
  // the runs: a clear track from where the drop started down to its head; the head a big drop
  float track = 0.0, head = 0.0, hsp = 0.0;
  for (int k = 0; k < 24; k++) { vec4 t = uTr[k]; if (t.w <= 0.0) continue;
    float wob = sin(p.y * 61.0 + t.x * 300.0) * 0.0012 + sin(p.y * 17.0 + t.x * 90.0) * 0.002;
    float dx = abs(p.x - t.x - wob);
    float inTr = (1.0 - smoothstep(t.w * 0.5 - aa, t.w * 0.5 + aa, dx)) * step(t.z, p.y) * step(p.y, t.y);
    track = max(track, inTr * (1.0 - uTrA[k]));
    vec2 hd = (p - vec2(t.x + wob, t.z)) / vec2(t.w * 0.75, t.w * 0.95); float q = length(hd);
    float hm = (1.0 - smoothstep(1.0 - aa / t.w, 1.0 + aa / t.w, q)) * step(t.z, t.y - 0.001);
    if (hm > head) { head = hm; hsp = pow(max(dot(normalize(vec3(hd * 0.9, sqrt(max(0.0, 1.0 - q * q)) + 0.15)), normalize(vec3(-0.35, 0.55, 0.75))), 0.0), 36.0); } }
  track *= dry;
  // the haze: fine dew scattering the light — the view behind it 20–40 % of its contrast where wet
  float haze = wet * dry * (1.0 - track) * uFogA * (0.82 + 0.18 * vnoise(p * 140.0));
  // (inside a big drop the haze is gone: a lens, clearer, its rim dark, its spark)
  float lens = max(d2.x * far2, head);
  float a = haze * (1.0 - 0.75 * lens * wet);
  vec3 col = uFog;
  float rim = max(d2.y * far2, 0.0) * wet * dry;
  col = mix(col, uFog * 0.7, rim * 0.4);
  col = mix(col, uFog * 1.06, lens * 0.35);   // (a lens: the bright outside gathered in its middle)
  float sp = (d2.z * far2 + d1.z * far1 * 0.5) * wet * dry + hsp * head;
  a = max(a, rim * 0.35 + lens * wet * dry * 0.18) + sp * 0.7;
  col += uSpec * sp;
  // the ice in the bottom corners (below 0 °C): white, crystalline, opaque at its heart
  float iceT = smoothstep(1.4, -0.4, T) * uIce * dry;
  if (iceT > 0.0) { float cr = vnoise(p * 900.0) * 0.5 + vnoise(p * 2600.0) * 0.5; float ice = iceT * (0.75 + 0.25 * cr);
    col = mix(col, vec3(0.93, 0.95, 0.98) * (0.6 + 0.4 * length(uFog)), ice); a = max(a, ice * 0.92); }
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
        uFog: { value: new THREE.Color(0.86, 0.88, 0.9) }, uSpec: { value: new THREE.Color(1, 1, 1) }, uFogA: { value: 0.7 }, uTr: { value: tr }, uTrA: { value: new Array(24).fill(0) } } });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); mesh.position.set((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, r.z + 0.0006); mesh.renderOrder = 3;
    scene.add(mesh);
    // the runs on this pane: where they start (in the wetter lower part), when (in the dew's age), how they go — jerks down to the bead
    const R = rng(911 + i * 77), runs = [];
    for (let k = 0; k < 40; k++) { const x = 0.03 + (w - 0.06) * R(); runs.push({ x, y0: h * (0.12 + 0.36 * Math.pow(R(), 0.8)), at: 0.35 + 0.62 * R(), wd: 0.0035 + 0.0025 * R(), dur: 0.5 + 0.9 * R(), jerks: 3 + Math.floor(R() * 4), seed: R() }); }
    runs.sort((a, b) => a.at - b.at);
    return { mesh, m, w, h, runs };
  });
  // the state: th — the dew's threshold (°C; it rises to the dew point as the night goes), age 0…1 (the drops' growth), dry 0…1,
  // ice 0…1, t — the film's seconds (the runs move in them), runAge — the dew's age in the same units as each run's `at`;
  // fog/spec — the haze's colour lit (the day's light from behind; at night the room's lamp)
  function set({ wetness = 0, age = 0, dry = 0, ice = 0, t = 0, fog, fogA = 0.7 }) {
    const th = -3 + (TD + 3) * Math.min(1, wetness);
    for (const P of panes) { const u = P.m.uniforms; u.uTh.value = th; u.uAge.value = age; u.uDry.value = dry; u.uIce.value = ice; if (fog) u.uFog.value.copy(fog); u.uFogA.value = fogA;
      // the runs that have started: each slides down from y0 in jerks over its duration (film seconds from when the age passed its `at`)
      let n = 0;
      for (const r of P.runs) { if (n >= 24) break; if (age < r.at) continue;
        const k = Math.min(1, (age - r.at) / (r.dur * 0.08));   // (age runs 0→1 over the night's ~12 film-seconds… see main)
        const steps = r.jerks, q = k * steps, j = Math.floor(q), f = q - j, e = (j + Math.min(1, f * 3)) / steps;   // (a jerk, a pause)
        const yh = Math.max(0, r.y0 * (1 - e));
        u.uTr.value[n].set(r.x, r.y0, yh, r.wd * (0.7 + 0.3 * Math.min(1, age * 1.2)));
        u.uTrA.value[n] = Math.min(1, Math.max(0, (age - r.at - 0.25) / 0.5)) * 0.85;   // (the track fogs over again)
        n++; }
      for (; n < 24; n++) u.uTr.value[n].set(0, 0, 0, 0); }
  }
  return { panes, set };
}
