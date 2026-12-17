import * as THREE from 'three';

// The air's arrows — the owner's reference 2026-12-16 (an explainer picture: fat glowing arrows, their colour the air's temperature —
// red at the radiator, orange, yellow as it cools, pale blue cooled; thin dashed loops for the room's circulation). Here they move:
// separate arrows slide along each path at the air's real speed (the realist: the jet 0,2–0,5 m/s, the cold down the glass 0,15–0,3),
// always turned to the camera; under the sill they are seen «x-ray» through it. Wrong take: the jet hits the sill's underside, runs out
// to its nose and up into the room; the cold slides down the glass, along the sill and off its nose. Right take: through the grille the
// jet goes up the glass, clings to it 0,6–0,8 m, then off into the room; the blue shortens and dies. Paths in the y-z section at their x.
// the film loops (docs/films.md §1): the arrows' pattern repeats every sp / v seconds, so v is nudged to fit a whole number of
// repeats into the loop — the last frame's arrows stand where the first frame's do
export const LOOP = 16;
const fitLoop = (v, sp) => Math.max(1, Math.round(LOOP * v / sp)) * sp / LOOP;
export const HOT = [0xff3a24, 0xff8a2a, 0xffc861, 0xffd98a];   // (the stops along a warm path: hot, warm, cooling, room-warm — the realist: rising air is warmer than the room, never blue)
export const COLD = [0x4aa3ff, 0x4aa3ff, 0x7bbcff, 0x9fd0ff];

const VS = `attribute vec3 tng; attribute float side; attribute float s; uniform float uHalf;
varying float vS; varying float vX;
void main() {
  vec4 c = modelMatrix * vec4(position, 1.0);
  vec3 t = normalize(mat3(modelMatrix) * tng), v = normalize(cameraPosition - c.xyz);
  vec3 d = normalize(cross(t, v));
  c.xyz += d * side * uHalf;
  vS = s; vX = side;
  gl_Position = projectionMatrix * viewMatrix * c;
}`;
const FS = `uniform float uT, uV, uLen, uAlpha, uHead, uSp, uL, uDash; uniform vec3 uC0, uC1, uC2, uC3; uniform vec4 uStops;
varying float vS; varying float vX;
vec3 ramp(float k) { // the colour along the path (0…1): four stops
  if (k < uStops.y) return mix(uC0, uC1, smoothstep(uStops.x, uStops.y, k));
  if (k < uStops.z) return mix(uC1, uC2, smoothstep(uStops.y, uStops.z, k));
  return mix(uC2, uC3, smoothstep(uStops.z, uStops.w, k)); }
void main() {
  float s = vS; float lenNow = min(uLen, uHead); if (s > lenNow) discard;
  float x = abs(vX);
  float a = fract((s - uT * uV) / uSp) * uSp / uL;   // (0…1 along one arrow, tail → head; > 1 the gap)
  float alpha = 0.0, core = 0.0;
  if (uDash > 0.5) {   // a thin dashed line: the room's slow loops
    float on = step(a, 0.55); alpha = on * (1.0 - smoothstep(0.5, 1.0, x)) * 0.55; }
  else {
    // separate arrows sliding along the path (the owner 2026-12-16: «лучше, чем сплошные линии, если анимация зациклена»): a shaft
    // (0,36), a head from 0,6 (1,0 → 0), its tail fading in; each fades out as it reaches the path's end
    float hw = a < 0.6 ? 0.36 : (a <= 1.0 ? (1.0 - (a - 0.6) / 0.4) : 0.0);
    float d = x - hw * 0.62;
    float body = 1.0 - smoothstep(-0.015, 0.015, d);
    float glow = exp(-max(d, 0.0) * 16.0) * 0.35 * step(a, 1.05);
    alpha = max(body, glow) * smoothstep(0.0, 0.3, a) * step(a, 1.05);
    core = body * (1.0 - smoothstep(0.0, hw * 0.62 + 0.001, x)) * 0.45; }
  float k = clamp(s / uLen, 0.0, 1.0);
  vec3 c = mix(ramp(k), vec3(1.0), core);
  float ends = smoothstep(0.0, 0.05, s) * (1.0 - smoothstep(lenNow - 0.14, lenNow, s));
  gl_FragColor = vec4(c, alpha * ends * uAlpha);
#ifdef XRAY
  gl_FragColor.a *= 0.38;
#endif
  if (gl_FragColor.a < 0.01) discard;
}`;

// a path through 3D points [x, y, z] (or (z, y) pairs at x) → a ribbon's centre line (both sides at each point), its tangents and its length so far
function line(x, pts) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => p.length === 3 ? new THREE.Vector3(...p) : new THREE.Vector3(x, p[1], p[0])), false, 'centripetal');
  const n = 200, P = curve.getSpacedPoints(n), pos = [], tng = [], side = [], S = [], idx = [];
  let s = 0;
  for (let i = 0; i <= n; i++) { if (i) s += P[i].distanceTo(P[i - 1]);
    const t = P[Math.min(n, i + 1)].clone().sub(P[Math.max(0, i - 1)]).normalize();
    for (const sd of [-1, 1]) { pos.push(P[i].x, P[i].y, P[i].z); tng.push(t.x, t.y, t.z); side.push(sd); S.push(s); }
    if (i < n) { const a = 2 * i; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('tng', new THREE.Float32BufferAttribute(tng, 3)); g.setAttribute('side', new THREE.Float32BufferAttribute(side, 1)); g.setAttribute('s', new THREE.Float32BufferAttribute(S, 1)); g.setIndex(idx);
  return { g, len: s };
}
export function stream(x, pts, { v, ramp = HOT, stops = [0, 0.3, 0.62, 1], half = 0.1, sp = 0.36, L = 0.25, dash = false, phase = 0 }) {
  const { g, len } = line(x, pts);
  const C = ramp.map((c) => new THREE.Color(c));
  const uniforms = { uT: { value: 0 }, uV: { value: fitLoop(v, sp) }, uLen: { value: len }, uAlpha: { value: 1 }, uHead: { value: 99 }, uHalf: { value: half }, uSp: { value: sp }, uL: { value: L }, uDash: { value: dash ? 1 : 0 },
    uC0: { value: C[0] }, uC1: { value: C[1] }, uC2: { value: C[2] }, uC3: { value: C[3] }, uStops: { value: new THREE.Vector4(...stops) } };
  const m = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms });
  const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 6; mesh.frustumCulled = false;
  // (the same faint through what hides it — the sill, the radiator: the cause seen)
  const mx = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, uniforms, defines: { XRAY: 1 } });
  const ghost = new THREE.Mesh(g, mx); ghost.renderOrder = 5; ghost.frustumCulled = false; mesh.add(ghost);
  return { mesh, len, u: uniforms, phase };
}

export function buildAir(scene, W) {
  const G = new THREE.Group(); scene.add(G);
  const gz = W.glass[0] + 0.03, top = W.sill.top, nose = W.sill.z1, rTop = W.rad.y0 + 0.6, grille = W.grille;
  // the owner 2026-12-16 (his drawing over the frame): few arrows, no blue — wrong: the jet hits the sill's underside, spreads under it
  // forward and to both sides and curls up past its nose and its ends; right: three through the grille, up the glass
  const u = top - 0.03, ex = W.sill.x1 + 0.06;
  const warmW = [
    [[0.05, rTop - 0.08, -0.03], [0.05, u - 0.01, -0.02], [0.05, u, 0.1], [0.05, u - 0.002, nose - 0.04], [0.05, u + 0.03, nose + 0.04], [0.05, top + 0.1, nose + 0.09], [0.03, top + 0.34, nose + 0.16], [0, top + 0.56, nose + 0.28]],
    [[-0.3, rTop - 0.08, -0.03], [-0.34, u - 0.01, -0.02], [-0.58, u, 0.04], [-ex + 0.02, u + 0.005, 0.07], [-ex - 0.03, top + 0.1, 0.09], [-ex - 0.06, top + 0.34, 0.13], [-ex - 0.08, top + 0.56, 0.2]],
    [[0.4, rTop - 0.08, -0.03], [0.44, u - 0.01, -0.02], [0.66, u, 0.04], [ex - 0.02, u + 0.005, 0.07], [ex + 0.03, top + 0.1, 0.09], [ex + 0.06, top + 0.34, 0.13], [ex + 0.08, top + 0.56, 0.2]] ];
  // (the realist: the jet from a grille ~240 mm off the glass rises straight, spreading 10–12° a side, and is drawn onto the glass only
  // 0,5–0,7 m up)
  const warmR = (x) => [[x, rTop - 0.08, grille.z - 0.01], [x, rTop + 0.02, grille.z], [x, top + 0.02, grille.z], [x, top + 0.25, grille.z - 0.04], [x, top + 0.55, gz + 0.04], [x, top + 0.75, gz], [x, top + 1.0, gz], [x, top + 1.2, gz + 0.06], [x, top + 1.36, gz + 0.28]];
  const S = { wrong: [], right: [], room: [] };
  for (const p of warmW) S.wrong.push(stream(0, p, { v: 0.32, stops: [0, 0.4, 0.75, 1], sp: 0.3, L: 0.18 }));
  for (const x of [-0.4, 0.02, 0.42]) S.right.push(stream(0, warmR(x), { v: 0.45, stops: [0, 0.35, 0.7, 1], sp: 0.3, L: 0.18 }));
  for (const k of ['wrong', 'right', 'room']) for (const st of S[k]) G.add(st.mesh);
  // mix: 0 — wrong, 1 — right (the grille in: the new paths grow from their start, the old fade); t — the film's seconds; alpha — all
  function set(t, mix = 0, alpha = 1) {
    for (const st of S.wrong) { st.u.uT.value = t; st.u.uAlpha.value = alpha * (1 - mix); st.mesh.visible = alpha * (1 - mix) > 0.01; }
    for (const st of S.right) { st.u.uT.value = t; st.u.uAlpha.value = alpha * Math.min(1, mix * 3); st.u.uHead.value = mix >= 1 ? 99 : st.len * Math.min(1, mix * 1.4); st.mesh.visible = alpha * mix > 0.01; }
    for (const st of S.room) { st.u.uT.value = t; st.u.uAlpha.value = alpha; st.mesh.visible = alpha > 0.01; }
  }
  set(0);
  return { group: G, set, streams: S };
}
