import * as THREE from 'three';

// Water for the «Разрез» films, drawn as functions of the film's time (frames in any order): the surface (rings from where a jet hits,
// churn and foam round it, the sky by Fresnel, the sun's glint) and a falling jet (a lathe thinning as it speeds up: r = r0 √(v0 / v);
// dark edges and a lighter core — what is behind bent by the column — streaks of light running down, a wobble growing as it falls).
// NB: a `#include` in a shader — on a line of its own (on a line with code the shader does not compile and draws nothing).
export const G = 9.81;
const NOISE = `float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
    float fb(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * vn(p); p *= 2.03; a *= 0.5; } return s; }`;

// the surface: a disc of radius r; U.uImp — where the jet hits (x, z), U.uOn — how hard (0 calm … 1)
export function waterSurface(sunDir, r) {
  const U = { uT: { value: 0 }, uImp: { value: new THREE.Vector2() }, uOn: { value: 0 }, uSun: { value: sunDir.clone().normalize() }, uCam: { value: new THREE.Vector3() } };
  const mat = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false,
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform float uT, uOn; uniform vec2 uImp; uniform vec3 uSun, uCam; varying vec3 vW; ${NOISE}
      float hgt(vec2 p){ float r = length(p - uImp); float ring = sin(r * 70.0 - uT * 16.0) * exp(-r * 6.0) * 0.004 * uOn;
        float churn = (fb(p * 22.0 + vec2(uT * 1.7, -uT * 1.3)) - 0.5) * 0.006 * exp(-r * 8.0) * uOn + (fb(p * 9.0 - uT * 0.4) - 0.5) * 0.002;
        return ring + churn; }
      void main(){ vec2 p = vW.xz; float e = 0.002; vec3 n = normalize(vec3(hgt(p - vec2(e, 0)) - hgt(p + vec2(e, 0)), 2.0 * e, hgt(p - vec2(0, e)) - hgt(p + vec2(0, e))));
        vec3 v = normalize(uCam - vW); float fr = 0.03 + 0.97 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
        vec3 col = mix(vec3(0.16, 0.34, 0.40), vec3(0.80, 0.88, 0.95), fr);
        col += vec3(1.0, 0.95, 0.85) * pow(max(dot(reflect(-uSun, n), v), 0.0), 220.0) * 3.0;
        float r = length(p - uImp), foam = smoothstep(0.55, 0.75, fb(p * 30.0 + vec2(uT * 2.3, uT * 1.1))) * exp(-r * 9.0) * 1.6 + smoothstep(0.62, 0.8, fb(p * 46.0 - uT * 0.9)) * exp(-r * 4.0) * 0.5;
        col = mix(col, vec3(0.97), clamp(foam * uOn, 0.0, 0.9));
        gl_FragColor = vec4(col, 0.92);
        #include <colorspace_fragment>
      }` });
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(r, 64), mat); mesh.rotation.x = -Math.PI / 2; mesh.renderOrder = 3;
  return { mesh, U };
}

// the jet: set(t, cam, top, bot) rebuilds it from the nozzle (x, z, r0, v0 going down) to bot
export function waterJet(sunDir, { x, z, r0, v0 }) {
  const U = { uT: { value: 0 }, uTop: { value: 0 }, uCam: { value: new THREE.Vector3() }, uSun: { value: sunDir.clone().normalize() } };
  const mat = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `uniform float uT, uTop; varying vec3 vW, vN; varying float vD;
      void main(){ vec3 p = position; float d = uTop - p.y; vD = d;
        p.x += sin(d * 9.0 - uT * 23.0) * 0.004 * d + sin(d * 17.0 - uT * 31.0) * 0.002 * d; p.z += cos(d * 11.0 - uT * 27.0) * 0.003 * d;
        vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float uT; uniform vec3 uCam, uSun; varying vec3 vW, vN; varying float vD; ${NOISE}
      void main(){ vec3 v = normalize(uCam - vW); float edge = 1.0 - abs(dot(normalize(vN), v));
        float a = atan(vW.z, vW.x); float st = fb(vec2(a * 3.0, vD * 9.0 + uT * 14.0));
        vec3 col = mix(vec3(0.62, 0.78, 0.84), vec3(0.22, 0.34, 0.40), smoothstep(0.35, 0.95, edge));
        col = mix(col, vec3(1.0), smoothstep(0.55, 0.85, st) * 0.8);
        col += vec3(1.0, 0.95, 0.85) * pow(max(dot(reflect(-uSun, normalize(vN)), v), 0.0), 30.0) * 1.6;
        float al = 0.4 + 0.5 * pow(edge, 1.5) + 0.3 * smoothstep(0.5, 0.9, st);
        gl_FragColor = vec4(col, clamp(al, 0.0, 0.95));
        #include <colorspace_fragment>
      }` });
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat); mesh.renderOrder = 4;
  function set(t, cam, top, bot) {
    mesh.visible = bot < top - 0.002; if (!mesh.visible) return;
    const pts = [], n = 40;
    for (let i = 0; i <= n; i++) { const y = top - (top - bot) * i / n, v = Math.sqrt(v0 * v0 + 2 * G * (top - y)); pts.push(new THREE.Vector2(r0 * Math.sqrt(v0 / v), y)); }
    pts.push(new THREE.Vector2(0.0001, bot)); pts.unshift(new THREE.Vector2(0.0001, top));
    mesh.geometry.dispose(); mesh.geometry = new THREE.LatheGeometry(pts, 20); mesh.geometry.translate(x, 0, z);
    U.uT.value = t; U.uTop.value = top; U.uCam.value.copy(cam);
  }
  return { mesh, U, set };
}
