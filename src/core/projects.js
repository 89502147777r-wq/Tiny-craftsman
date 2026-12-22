import { MODEL_SCALE } from '../config.js';
import { PRICE, PALLETS } from './budget.js';
import { courses } from './clientHouse.js';

// The houses to choose from (the owner, 2026-12-22: by a first course nobody sees where the windows are and what size — «может быть
// проекты, чтобы можно было выбрать»): for each order of the career three projects — the plan, the windows, the door, the roof. A crew builds by
// it; built by hand it is a drawing to follow. k — what a buyer pays for its looks (× the price of a m²).
const W = (side, at, w = 1500, key = 'pvc2') => ({ side, at, w, h: 1265, sill: 1012, key }), F = (side, at, w = 1500) => ({ side, at, w, h: 2277, sill: 0, key: 'floor' }), D = (at, side = 'n') => ({ side, at, w: 1000, h: 2277, sill: 0, key: 'door1' });
const P = (key, name, a, b, roof, k, ops) => ({ key, name, a, b, k, courses: 11, ops, belt: true, roof: { style: roof } });
export const PROJECTS = [
  [P('a1', ['Компакт', 'Compact'], 8, 6, 'gable', 1, [D(1.6), W('n', -1.9), W('s', -2), W('s', 2)]),
    P('a2', ['Светлый', 'Sunny'], 8, 6, 'hip', 1.32, [D(0), W('n', -2.5), W('n', 2.5), F('s', -1.9, 2000), F('s', 1.9, 2000), W('e', 0)]),
    P('a3', ['Семейный', 'Family'], 9.2, 6.6, 'gable', 1, [D(0), W('n', -2.8), W('n', 2.8), W('s', -2.8), W('s', 0), W('s', 2.8), W('w', 0)])],
  [P('b1', ['Классика', 'Classic'], 10, 7, 'gable', 1, [D(0), W('n', -3), W('n', 3), W('s', -3), W('s', 3), W('e', 0)]),
    P('b2', ['Панорама', 'Panorama'], 10, 7, 'hip', 1.3, [D(3), W('n', -2.6, 2000), F('s', -3.1, 2100), F('s', 0, 2100), F('s', 3.1, 2100), W('w', 0), W('e', 0)]),
    P('b3', ['Простор', 'Space'], 11, 7.4, 'gable', 1, [D(0), W('n', -3.4, 1800), W('n', 3.4, 1800), W('s', -3.6, 1800), W('s', 0, 1800), W('s', 3.6, 1800), W('w', 0)])],
  [P('c1', ['Усадьба', 'Homestead'], 11, 8, 'gable', 1, [D(0), W('n', -3.4), W('n', 3.4), W('s', -3.5), W('s', 0), W('s', 3.5), W('e', -1.8), W('w', 1.8)]),
    P('c2', ['Вилла', 'Villa'], 11, 8, 'hip', 1.26, [D(-3), W('n', 0, 2000), W('n', 3.4, 2000), F('s', -3.5, 2400), F('s', 0, 2400), F('s', 3.5, 2400), W('e', 0, 1800), W('w', 0, 1800)]),
    P('c3', ['Большая семья', 'Big family'], 12, 8.4, 'hip', 1.04, [D(0), W('n', -4, 1800), W('n', 4, 1800), W('s', -4.2, 1800), W('s', -1.4, 1500), W('s', 1.4, 1500), W('s', 4.2, 1800), W('e', 0), W('w', 0)])],
];
export const projectsOf = (n) => PROJECTS[Math.min(n, PROJECTS.length) - 1];
export const projectBy = (key) => PROJECTS.flat().find((p) => p.key === key) || null;
export const wallVolume = (p) => { let v = 0; for (const q of courses(p)) v += (q.b - q.a) / 1000 * 0.25 * 0.3; return v; };
// the materials at the game's prices (USD; the foreman's way of counting — against a house built whole by the test: ± 8 %)
export function materials(p) {
  const A = (p.a + 0.1) * (p.b + 0.1), per = 2 * (p.a + p.b), roofA = (p.a + 1) * (p.b + 1), R = PRICE.roof, blocks = courses(p).length;
  const slab = A * (0.35 * PRICE.haul + 0.15 * PRICE.sand + 0.1 * PRICE.gravel + 0.25 * PRICE.concrete + 22) + per * 0.5 * PRICE.board;
  const walls = Math.ceil(blocks / PALLETS.block.n) * PALLETS.block.usd + per * 0.35 * PRICE.dpc + p.ops.reduce((s, o) => s + (o.w + 500) / 1000 * PRICE.lintel, 0) + per * 24;
  const roof = roofA * (R.joists + R.frame + R.memb + R.battens + 15) + R.ridge + R.trim + R.plate * Math.sqrt(roofA) * 4;
  const wins = p.ops.reduce((s, o) => s + (o.key.startsWith('door') ? PRICE.door : o.w * o.h / 1e6 * (o.key === 'floor' ? PRICE.windowBig : PRICE.window)), 0);
  return Math.round((slab + walls + roof + wins) / 50) * 50;
}

// ---- drawn: the face to the street and the plan, with their sizes ------------------------------------------
const ru = (v) => String(v).replace('.', ',');
export function sketch(p, en = false) {
  const k = 170 / 12.4, cx = 100, w = p.a * k, h = p.b * k, hip = p.roof.style === 'hip', f = (v) => v.toFixed(1), top = 62, H = 2.9 * k, base = top + H, py = base + 26, m = en ? 'm' : 'м';
  const rh = Math.min(2.6, p.b * 0.3) * k, e = 0.5 * k, x0 = cx - w / 2;
  // (the face: seen from the street its left is the plan's right — the door where it is seen)
  const face = p.ops.filter((o) => o.side === 'n').map((o) => { const x = cx - o.at * k - o.w / 2000 * k, y = base - ((o.sill || 0) + o.h) / 1000 * k, W = o.w / 1000 * k, Hh = o.h / 1000 * k; return `<rect x="${f(x)}" y="${f(y)}" width="${f(W)}" height="${f(Hh)}" class="${o.key.startsWith('door') ? 'dr' : 'gl'}"/>${o.key.startsWith('door') ? '' : `<path d="M${f(x + W / 2)} ${f(y)}v${f(Hh)}" class="ln"/>`}`; }).join('');
  const roof = hip ? `M${f(x0 - e)} ${f(top)}L${f(x0 + h * 0.42)} ${f(top - rh)}H${f(x0 + w - h * 0.42)}L${f(x0 + w + e)} ${f(top)}z` : `M${f(x0 - e)} ${f(top)}V${f(top - rh)}H${f(x0 + w + e)}V${f(top)}z`;
  const t = 0.3 * k, gaps = p.ops.map((o) => { const X = o.side === 'n' || o.side === 's', L = o.w / 1000 * k, c = o.at * k, a = X ? [cx - c - L / 2, o.side === 'n' ? py + h - t : py, L, t] : [o.side === 'e' ? x0 : x0 + w - t, py + h / 2 - c - L / 2, t, L]; return `<rect x="${f(a[0])}" y="${f(a[1])}" width="${f(a[2])}" height="${f(a[3])}" class="${o.key.startsWith('door') ? 'dr' : 'gl'}"/>`; }).join('');
  return `<svg class="pr-svg" viewBox="0 0 200 ${f(py + h + 22)}" aria-hidden="true"><path d="M8 ${f(base)}H192" class="gr"/><rect x="${f(x0)}" y="${f(top)}" width="${f(w)}" height="${f(H)}" class="wl"/><path d="${roof}" class="rf"/>${face}
    <path d="M${f(x0)} ${f(py)}h${f(w)}v${f(h)}h${f(-w)}zM${f(x0 + t)} ${f(py + t)}v${f(h - 2 * t)}h${f(w - 2 * t)}v${f(-(h - 2 * t))}z" class="wl" fill-rule="evenodd"/>${gaps}<text x="${cx}" y="${f(py + h + 14)}">${en ? p.a : ru(p.a)} ${m}</text><text x="${f(cx)}" y="${f(py + h / 2 + 3)}">${en ? p.b : ru(p.b)} ${m} ↕</text></svg>`;
}

// ---- on the plot: the project chosen, where it stands (its record; or the ground it was marked on) -----------
const M = 1 / MODEL_SCALE;
export function projectOf(app) {
  const r = app.objects.all('project')[0], p = r && projectBy(r.key); return p ? { ...p, cx: r.x * MODEL_SCALE, cz: r.z * MODEL_SCALE, id: r.id } : null;
}
// where it can stand: on an outline / a slab of its size already there, else in the middle of the plot. → { x, z, outline } or { why }
export function siteFor(app, p) {
  const outs = app.objects.all('outline').filter((o) => o.kind === 'rect'), fit = outs.find((o) => Math.abs((o.x1 - o.x0) - (p.a + 0.1) * M) < 0.3 * M && Math.abs((o.z1 - o.z0) - (p.b + 0.1) * M) < 0.3 * M);
  if (fit) return { x: (fit.x0 + fit.x1) / 2, z: (fit.z0 + fit.z1) / 2, outline: fit };
  const t = app.terrain; let work = app.objects.all('unit').length + app.objects.all('form').length; for (let i = 0; i < t.conc.length && !work; i += 3) if (t.conc[i] > 0.02 * M) work = 1;
  return work ? { why: 'started' } : { x: 0, z: 0.4 * M, outline: null };
}
