// Series 3 — the pipe cut open at the vent (the owner 2026-12-18: «не понравилось, как изобразил анимацию замерзания — сделай реалистично
// и залипательно»). The copper's front half taken away over the cold run (a clip box), the cut drawn flat through the pipe's axis:
// the copper's wall 0,9 mm (its sawn face), the water, the ice. How a pipe freezes (Gilpin 1977, the freezing of water pipes): the water
// cools below 0 °C, then the ice nucleates at the coldest wall and DENDRITES — thin feathery plates — shoot through the water in a
// fraction of a second (a loose mesh, most of it still water); then the solid ice grows from the wall in, as an annulus (thicker on the
// colder, upper side — the cold air sinks onto the pipe), columnar crystals across it, the air pushed out of the water ahead of the
// front gathering as bubbles in the middle (the milky core); the annulus closes — the plug — and its end creeps on toward the tap as a
// long cone with the dendrites ahead of it. Outside: the hoarfrost needles growing radially out of the copper (0,5–2 mm).
import * as THREE from 'three';

// cut: { xa, xb } the run's open part (m); V the plan; ry, z the run's axis
export function buildIce({ V, ry, z, room, R }) {
  const XA = -0.52, XB = 0.12, Ro = V.r, Ri = V.r - V.wall;
  // ---- the clip: the copper and the frost's front half gone over the cut (the planes' negative sides all together — clipIntersection)
  const planes = [new THREE.Plane(new THREE.Vector3(0, 0, -1), z), new THREE.Plane(new THREE.Vector3(-1, 0, 0), XA), new THREE.Plane(new THREE.Vector3(1, 0, 0), -XB)];
  const clipOn = (m, on) => { const want = on ? planes : null; if (m.clippingPlanes !== want) { m.clippingPlanes = want; m.clipIntersection = true; m.needsUpdate = true; } };

  // ---- the cut face (a plane through the axis, facing the camera, the outer diameter high)
  const U = { uT: { value: 0 }, uA: { value: 1 }, uB: { value: 0 }, uXc: { value: -250 }, uAnn: { value: 0 }, uTaper: { value: 60 }, uNucW: { value: -1 }, uVs: { value: 900 },
    uP: { value: 0 }, uPush: { value: 0 }, uFlow: { value: 1 }, uRi: { value: Ri * 1000 }, uRo: { value: Ro * 1000 }, uA2: { value: 1 }, uWipe: { value: 1e4 } };
  const g = new THREE.PlaneGeometry(XB - XA, 2 * Ro, 1, 1);
  const mat = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: true,
    vertexShader: `varying vec2 vP; void main() { vP = vec2(${XA.toFixed(4)} + uv.x * ${(XB - XA).toFixed(4)}, (uv.y - 0.5) * ${(2 * Ro).toFixed(5)}) * 1000.0;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uT, uA, uB, uXc, uAnn, uTaper, uNucW, uVs, uP, uPush, uFlow, uRi, uRo, uA2, uWipe; varying vec2 vP;
      float h1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
      float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n1(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(h1(i), h1(i + 1.0), f); }
      float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
      float seg(vec2 p, vec2 a, vec2 d, float L) { float t = clamp(dot(p - a, d), 0.0, L); return length(p - a - d * t); }
      // the ice's thickness off the wall (mm) at x, on a side (1 the upper, colder; -1 the lower)
      float thick(float x, float side) { bool closed = uB > uA; float d = x < uA ? uA - x : (x > uB ? x - uB : 0.0);
        float cone = closed ? pow(clamp(1.0 - d / uTaper, 0.0, 1.0), 0.8) : 0.0, bell = exp(-pow((x - uXc) / 170.0, 2.0));
        float f = max(uAnn * bell * (side > 0.0 ? 1.12 : 0.9), cone * (side > 0.0 ? 1.0 : 0.985));
        // (the front not smooth: a slow wave and the cells' tips)
        float wav = (n1(x * 0.45 + side * 17.0) - 0.5) * 0.2 + (n1(x * 2.7 + side * 5.0) - 0.5) * 0.1;
        return uRi * min(1.0, f) + wav * f * (1.0 - f) * 3.0; }
      // the dendrites' length (mm) at x: the nucleation sweeps out from uXc at uVs mm/s; each plate grows ~35 mm/s behind it
      float dlen(float x) { float age = (uNucW - abs(x - uXc)) / uVs; return clamp(age * 60.0, 0.0, uRi * 1.7); }
      // a dendrite (the realist): a thin plate edge-on — a needle from the wall at 30–150°, short side plates off it at ±60°, one side then
      // the other (no fir-tree pairs), shorter toward its tip; a third broken off, drifting toward the axis; p = (x, off the wall)
      float fern(vec2 p, float wall) { float best = 0.0; float c0 = floor(p.x / 1.5);
        for (int k = -3; k <= 3; k++) { float c = c0 + float(k), s = c * 7.13 + wall * 91.7; if (h1(s + 1.9) > 0.7) continue;
          float x0 = (c + 0.15 + 0.7 * h1(s)) * 1.5, L = dlen(x0) * (0.3 + 0.7 * h1(s + 3.1)); if (L < 0.05) continue;
          float a = radians(30.0 + 120.0 * h1(s + 7.7)); vec2 d = vec2(cos(a), sin(a)), a0 = vec2(x0, 0.0);
          float loose = step(0.7, h1(s + 5.5)); a0 += loose * vec2(0.6 * sin(uT * 0.7 + s), 0.25 * L + 0.6 * max(0.0, uT - 5.0));
          float ds = seg(p, a0, d, L), t = clamp(dot(p - a0, d), 0.0, L);
          float kk = floor(t / 0.7 + 0.5), sd = mod(kk, 2.0) * 2.0 - 1.0, bl = max(0.0, (L - kk * 0.7) * 0.35) * step(0.5, kk); vec2 q = a0 + d * kk * 0.7;
          vec2 b1 = vec2(d.x * 0.5 - sd * d.y * 0.866, d.y * 0.5 + sd * d.x * 0.866);
          float db = seg(p, q, b1, bl);
          best = max(best, max(exp(-ds / 0.06), exp(-db / 0.045) * 0.7)); }
        return best; }
      void main() { float x = vP.x, y = vP.y, ay = abs(y); if (x > uWipe) discard;
        vec3 light = vec3(1.0) * (0.82 + 0.25 * smoothstep(-uRo, uRo, y));
        // the copper's sawn face: its wall 0,9 mm — the saw's lines along it, the bright edge outside
        if (ay > uRi) { float e = (ay - uRi) / (uRo - uRi); vec3 c = vec3(0.80, 0.42, 0.28) * (0.85 + 0.2 * n1(x * 9.0 + sign(y) * 3.0)) + vec3(0.3, 0.2, 0.12) * exp(-pow((e - 0.45) / 0.12, 2.0)); c = mix(c, vec3(0.25, 0.1, 0.05), smoothstep(0.88, 0.95, e)); c *= 1.0 - 0.75 * (1.0 - smoothstep(0.0, 0.06, e));
          gl_FragColor = vec4(c * light, uA2); return; }
        float side = y > 0.0 ? 1.0 : -1.0, dw = uRi - ay;
        float th = thick(x, side), thO = thick(x, -side), closedHere = max(step(2.0 * uRi - 0.01, th + thO), step(uA, x) * step(x, uB));
        bool inIce = dw < th || closedHere > 0.5 || (uRi + ay) < thO;   // (this side's annulus, or the other side's grown past the axis)
        float dwI = dw < th ? dw : uRi + ay;                          // (the distance into the ice from the wall it grew from)
        float trapped = step(uB, x) * step(uA, uB) * step(0.01, uP);
        // the water: dark clear blue, the light playing in it; the trapped water warming in colour with the pressure; the ice's push
        vec3 wat = vec3(0.012, 0.035, 0.062) * (0.9 + 0.25 * smoothstep(0.0, uRi, dw)) * (1.0 + 0.13 * smoothstep(4.98, 5.3, uT)) + 0.02 * vec3(0.5, 0.75, 1.0) * n2(vec2(x * 0.35 + uT * 0.6 * uFlow, y * 0.5 - uT * 0.25));
                float push = trapped * uPush * smoothstep(0.6, 1.0, sin((x - uB) * 0.09 - uT * 9.0)) * exp(-(x - uB) / 90.0);
        wat += vec3(0.25, 0.35, 0.45) * push * 0.5;
        // (frazil: tiny loose crystals drifting in the cold water before it sets)
        vec2 fp = vec2(x - uT * 1.8 * uFlow, y + sin(uT * 1.3 + x * 0.2) * 0.3); vec2 fc = floor(fp / 0.9); float fr = h2(fc);
        wat += vec3(0.6, 0.8, 1.0) * step(0.93, fr) * exp(-length(fract(fp / 0.9) - 0.5) / 0.05) * 0.6 * exp(-pow((x - uXc) / 260.0, 2.0)) * (1.0 - trapped);
        vec3 c = wat;
        // the dendrites (in the water only): from both walls
        float den = max(fern(vec2(x, uRi - y), 1.0), fern(vec2(x, uRi + y), 2.0)) * smoothstep(uNucW, uNucW - 4.0, abs(x - uXc));
        den *= 1.0 - smoothstep(5.5, 5.75, uT); c = c * (1.0 + 0.25 * smoothstep(0.1, 0.5, den)) + vec3(0.5, 0.68, 0.82) * smoothstep(0.3, 0.7, den) * (1.0 - smoothstep(0.85, 1.0, den) * 0.6);
        if (inIce) {
          // the ice: clear, faintly blue; columnar grains across it (long from the wall in); the bubbles toward the middle, the milky core
          vec2 gp = vec2(x / 1.1, dwI / 40.0); vec2 gi = floor(gp), gf = fract(gp); float m1 = 9.0, m2 = 9.0;
          for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) { vec2 o = vec2(i, j), r = o + vec2(h2(gi + o), h2(gi + o + 5.3)) - gf; float dd = dot(r, r); if (dd < m1) { m2 = m1; m1 = dd; } else if (dd < m2) m2 = dd; }
          float grain = 1.0 - smoothstep(0.0, 0.06, sqrt(m2) - sqrt(m1));
          // (clear ice reads dark like the water behind it — the cut catches the light on its grain boundaries, the plates' fine streaks
          // across it, the bubbles; the middle milky)
          float streak = n2(vec2(x * 3.5, dwI * 0.25)) * 0.5 + n2(vec2(x * 9.0, dwI * 0.5)) * 0.25;
          vec3 ice = vec3(0.028, 0.055, 0.085) * (1.0 + 0.45 * streak) + vec3(0.14, 0.17, 0.2) * grain * 0.3;
          float cw = 3.4 * clamp((uB - x) / 45.0, 0.0, 1.0) * clamp((x - uA) / 45.0, 0.0, 1.0) + 0.01, core = closedHere * (1.0 - smoothstep(cw * 0.25, cw, ay)), deep = smoothstep(0.35, 1.0, dwI / uRi);
          vec2 bp = vec2(x / 0.6, y / 1.0); vec2 bc = floor(bp); float bh = h2(bc + 11.0), br = 0.06 + 0.1 * h2(bc + 3.0); vec2 bo = vec2(h2(bc + 7.0), h2(bc + 9.0)) * 0.5 + 0.25;
          float bd = length((fract(bp) - bo) * vec2(1.0, 0.5)), bub = step(1.0 - 0.3 * max(deep, core) * smoothstep(0.3, 0.45, dwI / uRi), bh) * (smoothstep(br, br * 0.6, bd) * 0.5 + smoothstep(br * 0.35, 0.0, abs(bd - br * 0.8)) * 0.6);
          ice = mix(ice, vec3(0.7, 0.78, 0.86), core * 0.4 + bub * 0.7);
          // (the growing front's thin bright meniscus)
          ice += vec3(0.4, 0.58, 0.75) * exp(-max(0.0, th - dw) / 0.1) * (1.0 - closedHere) * step(dw, th) * (0.35 + 0.35 * smoothstep(0.55, 0.9, n1(x * 2.3 - uT * 3.0 + side * 9.0)));
          c = ice; }
        gl_FragColor = vec4(c * light, uA2); }` });
  const face = new THREE.Mesh(g, mat); face.position.set((XA + XB) / 2, ry, z); face.renderOrder = 2; room.add(face);

  // ---- the hoarfrost: needles out of the copper, radially, 0,4–2 mm, thicker in the cold (the vent's middle) and on the upper side; their
  // length grows from 0 (n: 0…1). Not on the front half over the cut (it is gone there)
  const N = 3000, cone = new THREE.ConeGeometry(0.0001, 1, 3, 1); cone.translate(0, 0.5, 0);
  const fM = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0, emissive: 0x9ab8e0, emissiveIntensity: 0.15 });
  const needles = new THREE.InstancedMesh(cone, fM, N); needles.frustumCulled = false; needles.renderOrder = 4; room.add(needles);
  const nd = []; for (let i = 0; i < N; i++) { const x = -0.6 + 0.78 * R(), bell = Math.exp(-Math.pow((x + 0.25) / 0.26, 2)); const patch = Math.sin(x * 140) * Math.sin(x * 57 + 1.3); if (R() > 0.15 + bell || patch < -0.35) { i--; continue; }
    let th = R() * Math.PI * 2; const up = Math.sin(th);   // (th from +z round to +y)
    if (x > XA && x < XB && Math.cos(th) > 0.05) th = Math.PI - th;   // (over the cut: onto the back half)
    nd.push({ x, th, L: (0.0003 + 0.0011 * Math.pow(R(), 2)) * (0.6 + 0.6 * Math.max(0, Math.sin(th))) * (0.3 + 0.7 * bell), tilt: (R() - 0.5) * 0.9, tz: (R() - 0.5) * 0.9, d: R() * 0.6 }); }
  const mm = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
  let lastN = -1;
  function setNeedles(n) { if (Math.abs(n - lastN) < 0.004) return; lastN = n; needles.visible = n > 0.01;
    nd.forEach((o, i) => { const k = Math.max(0, Math.min(1, (n - o.d) / 0.4)), L = o.L * k * k * (3 - 2 * k) + 1e-6;
      p.set(o.x, ry + Ro * Math.sin(o.th), z + Ro * Math.cos(o.th)); e.set(Math.PI / 2 - o.th + o.tilt, 0, o.tz); q.setFromEuler(e);
      // (the cone's +y onto the radial direction (0, sin th, cos th): a rotation about x by −(π/2 − th), then a little tilt)
      s.set(1, L, 1); mm.compose(p, q, s); needles.setMatrixAt(i, mm); });
    needles.instanceMatrix.needsUpdate = true; }
  setNeedles(0);
  // (the cut opening: a wipe along the pipe, the copper's front half lifted off from the tap's side — k 0…1)
  function setWipe(k) { const xb = XA + (XB - XA) * Math.max(0.001, k); planes[2].constant = -xb; U.uWipe.value = xb * 1000; }
  return { face, U, planes, clipOn, setWipe, setNeedles, needles, XA, XB };
}
