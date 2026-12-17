// Series 2 «Не тянет вытяжка» — the film's clock (docs/ideas/razrez.md «Серия 2 — план»). One film, DUR seconds, one take, the camera
// moving slowly (≤ 6 cm a frame — test 2rz), the light day.
export const DUR = 24;

const cl = (x) => Math.max(0, Math.min(1, x));
const ease = (x) => { x = cl(x); return x * x * (3 - 2 * x); };

// the camera's places (m): far — both rooms from up and the left (from the right the partition hides the radiator's corner: to see over
// it there the camera would stand 19 m up), the cut seen whole
export const SHOTS = {
  far: { pos: [-1.3, 7.6, 7.8], at: [1.55, 0.9, 0.8], fov: 47 },
};
const CAM = [[0, 'far'], [DUR, 'far']];
export function cameraAt(t) {
  for (let i = 1; i < CAM.length; i++) if (t <= CAM[i][0] || i === CAM.length - 1) {
    const [ta, a] = CAM[i - 1], [tb, b] = CAM[i], k = cl((t - ta) / (tb - ta));
    if (a === b) { const S = SHOTS[a], d = 0.035 * k; return { pos: S.pos.map((v, j) => v + (S.at[j] - v) * d), at: S.at, fov: S.fov }; }
    const A = SHOTS[a], B = SHOTS[b], e = ease(k), pa = A.pos.map((v, j) => v + (A.at[j] - v) * 0.035);
    const pos = pa.map((v, j) => v + (B.pos[j] - v) * e + (j === 1 ? 0.12 * Math.sin(Math.PI * e) : 0));
    return { pos, at: A.at.map((v, j) => v + (B.at[j] - v) * e), fov: A.fov + (B.fov - A.fov) * e };
  }
}

export function stateAt(t) {
  t = cl(t / DUR) * DUR;
  return { day: 1, cam: cameraAt(t), labels: {}, doorGap: 0.003 };
}
