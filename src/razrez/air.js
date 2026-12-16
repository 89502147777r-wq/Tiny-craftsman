import * as THREE from 'three';

// The air's arrows (the realist 2026-12-16): ribbons with chevrons running along them at the air's real speed; the colour is its
// temperature — red at the radiator, orange as it cools; blue the cold that falls down the glass. Wrong take: the warm jet (0,2–0,5 m/s)
// hits the sill's underside, runs out to its nose and up into the room; the cold (0,15–0,3 m/s) slides down the glass, along the sill
// and off its nose. Right take: through the grille the jet (0,4–0,6) goes up the glass and clings to it for 0,6–0,8 m; the blue
// shortens and dies. Paths in the y-z section (z toward the room), each at its x.
const RED = new THREE.Color(0xe8402c), ORANGE = new THREE.Color(0xf6a12e), BLUE = new THREE.Color(0x3d8ef2);

const VS = `attribute float s; attribute float w; varying float vS; varying float vW;
void main() { vS = s; vW = w; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FS = `uniform float uT, uV, uLen, uAlpha, uCool, uFade0, uFade1, uHead; uniform vec3 uA, uB;
varying float vS; varying float vW;
void main() {
  float s = vS, x = abs(vW - 0.5) * 2.0;
  if (s > uHead) discard;   // (the arrow grows from its start: the stream reaches so far)
  float sp = 0.12, a = fract((s - uT * uV) / sp);
  // a chevron «>» each spacing, running along; a thin body between
  float chev = 1.0 - smoothstep(0.07, 0.11, abs(a - 0.55 + x * 0.32));
  float body = (1.0 - smoothstep(0.16, 0.24, x)) * 0.55;
  float edge = 1.0 - smoothstep(0.86, 1.0, x);
  float k = max(chev, body) * edge;
  // (its two ends soft; the tail fades where the stream dies out)
  float ends = smoothstep(0.0, 0.04, s) * (1.0 - smoothstep(uFade0, uFade1, s)) * (1.0 - smoothstep(uHead - 0.05, uHead, s) * 0.0);
  vec3 c = mix(uA, uB, smoothstep(uCool - 0.12, uCool + 0.12, s / uLen));
  gl_FragColor = vec4(c, k * ends * uAlpha);
#ifdef XRAY
  gl_FragColor.a *= 0.4;
#endif
  if (gl_FragColor.a < 0.01) discard;
}`;

// a flat ribbon along a curve through the points (y, z) at x, its width across (along x), s — the length run so far
function ribbon(x, pts, width) {
  const curve = new THREE.CatmullRomCurve3(pts.map(([z, y]) => new THREE.Vector3(x, y, z)), false, 'centripetal');
  const n = 160, P = curve.getSpacedPoints(n), pos = [], S = [], Wd = [], idx = [];
  let s = 0;
  for (let i = 0; i <= n; i++) { if (i) s += P[i].distanceTo(P[i - 1]);
    pos.push(x - width / 2, P[i].y, P[i].z, x + width / 2, P[i].y, P[i].z); S.push(s, s); Wd.push(0, 1);
    if (i < n) { const a = 2 * i; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('s', new THREE.Float32BufferAttribute(S, 1)); g.setAttribute('w', new THREE.Float32BufferAttribute(Wd, 1)); g.setIndex(idx);
  return { g, len: s };
}
function stream(x, pts, { v, a = RED, b = ORANGE, cool = 0.45, width = 0.065 }) {
  const { g, len } = ribbon(x, pts, width);
  const m = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uT: { value: 0 }, uV: { value: v }, uLen: { value: len }, uAlpha: { value: 1 }, uCool: { value: cool }, uFade0: { value: len - 0.08 }, uFade1: { value: len }, uHead: { value: 99 },
      uA: { value: a.clone() }, uB: { value: b.clone() } } });
  const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 5; mesh.frustumCulled = false;
  // (and its «x-ray»: the same faint through what hides it — the sill, the radiator: the format's own trick, the cause seen)
  const mx = m.clone(); mx.uniforms = m.uniforms; mx.depthTest = false; mx.defines = { XRAY: 1 };
  const ghost = new THREE.Mesh(g, mx); ghost.renderOrder = 4; ghost.frustumCulled = false; mesh.add(ghost);
  return { mesh, len, m };
}

export function buildAir(scene, W) {
  const G = new THREE.Group(); scene.add(G);
  const gz = W.glass[0] + 0.016, top = W.sill.top, nose = W.sill.z1, rTop = W.rad.y0 + 0.6, grille = W.grille;
  // ---- wrong: under the sill and round its nose; the cold down the glass, along the sill, off the nose
  const warmW = (x) => [[-0.04, rTop + 0.01], [-0.03, top - 0.05], [0.06, top - 0.03], [0.2, top - 0.028], [nose + 0.022, top - 0.012], [nose + 0.035, top + 0.06], [nose + 0.07, top + 0.24], [nose + 0.25, top + 0.48], [nose + 0.62, top + 0.64]];
  const coldW = [[gz, 2.12], [gz, 1.6], [gz, 1.05], [gz + 0.01, top + 0.035], [gz + 0.08, top + 0.018], [0.05, top + 0.016], [nose - 0.02, top + 0.018], [nose + 0.03, top - 0.03], [nose + 0.06, top - 0.16], [nose + 0.08, top - 0.3]];
  // ---- right: up through the grille, onto the glass, along it 0,6–0,8 m, then off into the room
  const warmR = (x) => [[grille.z - 0.01, rTop + 0.01], [grille.z, top - 0.01], [grille.z - 0.01, top + 0.06], [gz + 0.02, top + 0.2], [gz, top + 0.45], [gz, top + 0.85], [gz + 0.01, top + 1.0], [gz + 0.12, top + 1.18], [gz + 0.45, top + 1.32]];
  const coldR = [[gz, 2.12], [gz, 1.95], [gz + 0.02, 1.82]];
  const S = { wrong: [], right: [] };
  for (const x of [-0.42, 0.02, 0.44]) S.wrong.push(stream(x, warmW(x), { v: 0.32, cool: 0.5 }));
  for (const x of [-0.3, 0.3]) S.wrong.push(stream(x, coldW, { v: 0.22, a: BLUE, b: BLUE }));
  for (const x of [-0.42, 0.02, 0.44]) S.right.push(stream(x, warmR(x), { v: 0.5, cool: 0.6 }));
  for (const x of [-0.3, 0.3]) S.right.push(stream(x, coldR, { v: 0.2, a: BLUE, b: BLUE }));
  for (const k of ['wrong', 'right']) for (const st of S[k]) G.add(st.mesh);
  // mix: 0 — wrong, 1 — right (the grille in: the new paths grow from their start, the old fade); t — the film's seconds; alpha — all
  function set(t, mix = 0, alpha = 1) {
    for (const st of S.wrong) { st.m.uniforms.uT.value = t; st.m.uniforms.uAlpha.value = alpha * (1 - mix); st.mesh.visible = alpha * (1 - mix) > 0.01; }
    for (const st of S.right) { const u = st.m.uniforms; u.uT.value = t; u.uAlpha.value = alpha * Math.min(1, mix * 3); u.uHead.value = mix >= 1 ? 99 : st.len * Math.min(1, mix * 1.4); st.mesh.visible = alpha * mix > 0.01; }
  }
  set(0);
  return { group: G, set, streams: S };
}
