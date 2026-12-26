import { MODEL_SCALE } from '../config.js';
import { wallUnits } from '../world/timberWalls.js';
import { PRICE, PALLETS } from './budget.js';
import { courses, floorsOf, lintelRow, wallLines } from './clientHouse.js';

// The houses to choose from (the owner, 2026-12-22: by a first course nobody sees where the windows are and what size — «может быть
// проекты, чтобы можно было выбрать»): for each order of the career three projects — the plan, the windows, the door, the roof. A crew builds by
// it; built by hand it is a drawing to follow. k — what a buyer pays for its looks (× the price of a m²).
const W = (side, at, w = 1500, key = 'pvc2') => ({ side, at, w, h: 1265, sill: 1012, key }), F = (side, at, w = 1500) => ({ side, at, w, h: 2277, sill: 0, key: 'floor' }), D = (at, side = 'n') => ({ side, at, w: 1000, h: 2277, sill: 0, key: 'door1' });
const P = (key, name, a, b, roof, k, ops) => ({ key, name, a, b, k, courses: 11, ops, belt: true, roof: { style: roof } });
const OLD = [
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
// a house of storeys (the owner, 2026-12-22: «двух- и трёхэтажные дома, с разными крышами и разными планировками»): floors — each its openings and
// bearing walls inside; well — the stair's opening in the slabs over it (m: x0, z0, x1, z1), the flight under it along its long side; a flat
// roof stands on a slab of its own with a parapet of two courses. notch: a corner cut out — a house round a yard. rooms: what is in it
const N = (at, w = 900, side = 'i1') => ({ side, at, w, h: 2277, sill: 0 }), I = (x, from, to, id = 'i1') => ({ id, x, from, to }), Z = (z, from, to, id = 'i1') => ({ id, z, from, to });
const T = (key, name, a, b, roof, floors, more = {}) => ({ key, name, a, b, k: 1, ops: floors.flatMap((f) => f.ops), floors: [...floors.map((f) => ({ courses: 11, inner: more.inner, ...f })), ...(roof === 'flat' ? [{ courses: 2, ops: [], inner: more.secs ? more.inner : [], parapet: true }] : [])], storeys: floors.length, belt: roof !== 'flat', roof: { style: roof, pitch: more.pitch }, ...more });
const same = (ops, n) => Array.from({ length: n }, () => ({ ops }));
const K1 = [W('n', -2.2, 1800), W('n', 2.4, 1500), W('s', -2.2, 1800), W('s', 2, 1200), W('w', -1.8), W('w', 1.8), W('e', -2.4, 1200), N(-2.4)];
const H1 = [W('n', -2.2, 1800), W('n', 2.4, 1500), W('s', -2.2, 2000), W('s', 1.9, 1200), W('w', -1.9), W('w', 1.9), W('e', -2.5, 1200), N(-2.4)];
const H2 = [W('n', -3.2, 1800), W('n', 0.2, 1500), W('n', 3.2, 1500), W('s', -2.8, 2000), W('s', 2.8, 2000), W('w', -2.2, 1200), W('w', 2.2, 1200), W('e', 2.2, 1200), N(-3, 1200)];
const M1 = [W('n', -3.4, 1800), W('n', 0.5, 1500), W('n', 3.8, 1500), W('s', -3.4, 2000), W('s', 1, 1200), W('s', 3.8, 1500), W('w', -1.9), W('w', 1.9), W('e', 0, 1800), N(-2.4), N(-2.4, 900, 'i2')];
const M3 = [W('n', -3.4, 2000), W('n', 0.8, 1200), W('n', 4.1, 1500), W('s', 0.3, 1200), W('s', 4.1, 1500), W('s2', -3.5, 2000), W('w2', 3), W('w', -2, 1800), W('e', -2.4), W('e', 2.2), N(-2.4), N(-2.4, 900, 'i2')];
const K2 = [W('n', -2.2, 1800), W('n', 2.8, 1500), W('s', -1.4, 1800), W('s2', 3, 1800), W('e', -1.8), W('e2', 2.8, 1200), W('w', -2.4), N(-2.4)];
const H3 = [W('n', -4, 1800), W('n', 0.2, 1500), W('n', 4, 1800), W('s', -4, 1800), W('s', 0, 1500), W('s', 4, 1800), W('w', -2.2, 1500), W('w', 2.2, 1200), W('e', -2.2, 1500), W('e', 2.2, 1200), N(-2.6), N(-2.6, 900, 'i2')];
const swap = (L, ...sub) => [...L.filter((o) => !sub.some((q) => q.side === o.side && Math.abs(q.at - o.at) < 0.9)), ...sub];
export const TALL = {
  k1: T('k1', ['Дуэт', 'Duet'], 9, 8, 'gable', [{ ops: swap(K1, D(2.4), F('s', -2.2, 2000)) }, { ops: K1 }], { inner: [I(0.5, -3.7, 3.7)], well: [3.1, -1.05, 4.15, 2.8], pitch: 35, rooms: ['гостиная-кухня, холл, 3 спальни', 'a living kitchen, a hall, 3 bedrooms'] }),
  k2: T('k2', ['Уголок', 'Corner'], 10, 9, 'gable', [{ ops: swap(K2, D(2.8), F('s', -1.4, 1800), F('s2', 3, 1800)) }, { ops: K2 }], { inner: [I(0.85, -4.2, 0.7)], notch: { sx: 1, sz: 1, w: 4, d: 3.5 }, well: [-4.65, -0.55, -3.6, 3.3], pitch: 30, rooms: ['гостиная с выходом во двор, кухня, 3 спальни', 'a living room to the yard, a kitchen, 3 bedrooms'] }),
  k3: T('k3', ['Куб', 'Cube'], 9, 8, 'flat', [{ ops: [D(-2.6), W('n', 2.2, 1800), F('s', -2.3, 2400), F('s', 2.3, 2400), W('w', 2.1, 1200), W('e', 2.1, 1200), N(-2.6, 1200)] }, { ops: [W('n', -2.6, 1800), W('n', 2.2, 1800), W('s', -2.3, 2000), W('s', 2.3, 2000), W('w', 2.1, 1200), W('w', -2, 1200), W('e', 2.1, 1200), N(-2.6)] }], { inner: [Z(0.4, -4.2, 4.2)], well: [-0.55, -0.85, 3.3, 0.2], col: 'anth', rooms: ['большая гостиная, кухня, 3 спальни', 'a big living room, a kitchen, 3 bedrooms'] }),
  m1: T('m1', ['Резиденция', 'Residence'], 11, 8.5, 'hip', [{ ops: swap(M1, D(0.5), F('s', -3.4, 2400), F('s', 3.8, 1800)) }, { ops: M1 }], { inner: [I(-1.4, -3.95, 3.95), I(2.2, -3.95, 3.95, 'i2')], well: [-1.2, -0.85, -0.15, 3], villa: true, pitch: 25, rooms: ['гостиная, кухня, кабинет, 4 спальни', 'a living room, a kitchen, a study, 4 bedrooms'] }),
  m2: T('m2', ['Скат', 'Slope'], 9, 7.5, 'mono', [{ ops: [D(1.4), W('n', -2.6), F('s', -2.6, 2000), F('s', 1.2, 1800), W('w', 0, 1800), W('e', -2.3, 1200), N(-2.2)] }, { ops: [W('n', -2.6), W('n', 1.4, 1800), W('s', -2.6, 1800), W('s', 1.2, 1800), W('w', 0, 1800), W('e', -2.3, 1200), N(-2.2)] }], { inner: [I(-0.6, -3.45, 3.45)], well: [3.1, -1.3, 4.15, 2.55], pitch: 12, col: 'anth', rooms: ['гостиная-кухня, холл, 2 спальни, кабинет', 'a living kitchen, a hall, 2 bedrooms, a study'] }),
  m3: T('m3', ['Дворик', 'Courtyard'], 12, 10, 'hip', [{ ops: swap(M3, D(0.8), F('s2', -3.5, 2400), F('s', 4.1, 2000)) }, { ops: M3 }], { inner: [I(-0.85, -4.7, 0.7), I(2.6, -4.7, 4.7, 'i2')], notch: { sx: -1, sz: 1, w: 5, d: 4 }, well: [1.35, -0.05, 2.4, 3.8], villa: true, pitch: 25, rooms: ['гостиная с двориком, столовая, кухня, 5 спален', 'a living room to the yard, a dining room, a kitchen, 5 bedrooms'] }),
  h1: T('h1', ['Башня', 'Tower'], 9, 8.5, 'hip', [{ ops: swap(H1, D(2.4), F('s', -2.2, 2000)) }, ...same(H1, 2)], { inner: [I(0.5, -3.95, 3.95)], well: [3.1, -0.85, 4.15, 3], pitch: 30, rooms: ['гостиная, кухня, 5 спален, мастерская', 'a living room, a kitchen, 5 bedrooms, a studio'] }),
  h2: T('h2', ['Лофт', 'Loft'], 10, 8.5, 'flat', [{ ops: swap(H2, D(-3), F('s', -2.8, 2400), F('s', 2.8, 2400)) }, ...same(H2, 2)], { inner: [Z(0.4, -4.7, 4.7)], well: [-0.05, -0.85, 3.8, 0.2], col: 'anth', rooms: ['общая гостиная, кухня, 6 спален', 'a shared living room, a kitchen, 6 bedrooms'] }),
  h3: T('h3', ['Большая семья', 'Big family'], 12, 9, 'gable', [{ ops: swap(H3, D(0.2), F('s', -4, 2000), F('s', 4, 2000)) }, ...same(H3, 2)], { inner: [I(-2, -4.2, 4.2), I(2, -4.2, 4.2, 'i2')], well: [0.8, -0.65, 1.85, 3.2], pitch: 35, rooms: ['гостиная, кухня, столовая, кабинет, 8 спален', 'a living room, a kitchen, a dining room, a study, 8 bedrooms'] }),
};
// A row of town houses (446, the owner: «таунхаусы»): three sections of 6 m under one flat roof, on strips in common, a bearing wall between the neighbours; each its door,
// its stair, its yard. secs: the sections, from the plan's −x — [x0, x1], to the middles of the walls between them; wells: the stair's opening in each. Sold section by section
const SEC = [[-8.85, -3.2], [-2.9, 2.9], [3.2, 8.85]], R1 = (up) => [...SEC.flatMap(([l, r]) => (up ? [W('n', l + 1.75, 1800), W('n', r - 1.15, 1200), W('s', l + 1.75, 1800), W('s', r - 1.2, 1200)] : [D(r - 1.15), W('n', l + 1.75, 1800), F('s', l + 2, 2400)]).map((o) => ({ ...o, at: +o.at.toFixed(2) }))), W('w', -1.9, 1200), W('e', -2.4, 1200)];
TALL.r1 = T('r1', ['Таунхаусы', 'Town houses'], 18.3, 9, 'flat', [{ ops: R1(false) }, { ops: R1(true) }], { inner: [I(-3.05, -4.2, 4.2), I(3.05, -4.2, 4.2, 'i2')], secs: [[-9.15, -3.05], [-3.05, 3.05], [3.05, 9.15]], wells: SEC.map(([, r]) => [+(r - 1.1).toFixed(2), -0.55, +(r - 0.05).toFixed(2), 3.3]), base: 'strip', col: 'anth', rooms: ['3 секции: в каждой гостиная-кухня, лестница и 2–3 спальни', '3 sections, each with a living kitchen, a stair and 2–3 bedrooms'] });
// (447, the owner: each section its own colour) the plaster of each: calm tones that part from one another in the sun and in the shade; over every door a canopy, by it a number
export const SEC_COLS = ['white', 'olive', 'beige'], SEC_CANOPY = 'slab';
export const hangOf = (p) => (p?.secs ? p.secs.length * 1140 : 0);   // (what those cost, bought by the facade crew as it hangs them: the canopy 1600 × 1300 with its anchors, the number)
export const secNear = (p, x) => { let b = 0, d = 1e9; p.secs.forEach(([l, r], i) => { const v = Math.abs(x * MODEL_SCALE - p.cx - (l + r) / 2); if (v < d) { d = v; b = i; } }); return b; };   // (the nearest one: a point past the ends of the row too)
export const secOf = (p, x) => { const i = (p.secs || []).findIndex(([a, b]) => x * MODEL_SCALE - p.cx >= a && x * MODEL_SCALE - p.cx < b); return i; };   // (which section a thing at x, model units, is in)
// (what is offered with each plot; OLD: 424's bigger one-storey ones, for a site begun then)
const one = (p) => ({ storeys: 1, rooms: ['', ''], ...p });
export const PROJECTS = [OLD[0].map(one), [one(OLD[1][0]), TALL.k1, TALL.k2], [TALL.k3, TALL.m2, TALL.m1], [TALL.m3, TALL.h1, TALL.h2], [TALL.h3, TALL.h1, TALL.h2], [TALL.r1]];
export const projectsOf = (n) => PROJECTS[Math.min(n, PROJECTS.length) - 1];
export const projectBy = (key) => PROJECTS.flat().find((p) => p.key === key) || OLD.flat().map(one).find((p) => p.key === key) || null;
export const footOf = (p) => p.a * p.b - (p.notch ? p.notch.w * p.notch.d : 0), areaOf = (p) => footOf(p) * (p.storeys || 1);
export const wallVolume = (p) => { let v = 0; for (const q of courses(p)) v += (q.b - q.a) / 1000 * 0.25 * 0.3; return v; };
// what has to stand for the checks (levelChecks.js)
export const needOf = (p) => { const f = footOf(p); return { area: [f * 0.9, f * 1.12], high: 2.4 * (p.storeys || 1), masonry: wallVolume(p) * 0.92, windows: p.ops.filter((o) => o.key && !o.key.startsWith('door')).length - ((p.storeys || 1) > 1 ? 1 : 0), slabs: floorsOf(p).length - 1, stairs: ((p.storeys || 1) - 1) * (p.wells?.length || 1) }; };
// strips and the floor between them (441, crewStrip.js): the trench 700 deep, 100 of gravel, 800 of concrete with its cage, the boards; the floor — 200 dug, sand, gravel,
// the film, 100 of insulation, the mesh, 100 of concrete
function stripCost(p) {
  const w = 0.4, inner = (p.inner || []).reduce((s, v) => s + (v.x != null ? p.b : p.a) - 0.7, 0), l = 2 * (p.a + p.b + 0.2 - 2 * w) + inner, F = (p.a + 0.1) * (p.b + 0.1) - l * w, mesh = (2 / 0.15 + 1) * PRICE.rebar;
  const earth = l * w * (0.7 * PRICE.haul + 0.1 * PRICE.gravel) + F * (0.2 * PRICE.haul + 0.1 * PRICE.sand + 0.1 * PRICE.gravel);
  return { earth, all: earth + l * (w * 0.8 * PRICE.concrete + 0.45 * PRICE.board + STEEL_M) + F * (PRICE.floor.film + 2 * PRICE.floor.xps50 + mesh + 0.1 * PRICE.concrete) };
}
const STEEL_M = 6;   // (the cage of a metre of strip)
// the materials at the game's prices (USD; against houses built whole by the test: ± 10 %)
export function materials(p) {
  if (p._mat) return p._mat; const f = footOf(p), A = (p.a + 0.1) * (p.b + 0.1), per = 2 * (p.a + p.b), F = floorsOf(p), n = F.length, R = PRICE.roof, blocks = courses(p).length;
  let slab = A * (0.35 * PRICE.haul + 0.15 * PRICE.sand + 0.1 * PRICE.gravel + 0.25 * PRICE.concrete + 22) + per * 0.5 * PRICE.board;
  const st = p.base === 'strip' ? stripCost(p) : null;
  const walls = Math.ceil(blocks / PALLETS.block.n) * PALLETS.block.usd + per * 0.35 * PRICE.dpc + p.ops.reduce((s, o) => s + (o.w + 500) / 1000 * PRICE.lintel, 0), over = (n - 1) * f * (PRICE.deck + 0.2 * PRICE.concrete + 21) + ((p.storeys || 1) - 1) * (p.wells?.length || 1) * PRICE.stair;
  let roof; if (p.roof.style === 'flat') roof = (p.a - 0.6) * (p.b - 0.6) * (PRICE.flat.vap + PRICE.flat.xps + PRICE.flat.wedge + PRICE.flat.memS); else { const g = (p.a + 1) * (p.b + 1) - (p.notch ? p.notch.w * p.notch.d : 0) + (p.notch ? 5 : 0); roof = per * 24 + g * (R.joists + R.frame + R.memb + R.battens + 15) + R.ridge + R.trim + R.plate * Math.sqrt(g) * 4; }
  const wins = p.ops.reduce((s, o) => s + (!o.key ? 0 : o.key.startsWith('door') ? PRICE.door : o.key.startsWith('gar') ? PRICE.garage : o.w * o.h / 1e6 * (o.key === 'floor' ? PRICE.windowBig : PRICE.window)), 0);
  const pit = A * (0.35 * PRICE.haul + 0.15 * PRICE.sand + 0.1 * PRICE.gravel); if (st) slab = st.all; p._parts = { earth: st?.earth ?? pit, found: st ? st.all - st.earth : slab - pit, walls: walls + over, roof, open: wins };
  return (p._mat = Math.round((slab + walls + over + roof + wins) / 50) * 50);
}

// (stage by stage: what a house sold unfinished is worth, levels.js)
export const materialParts = (p) => { materials(p); return p._parts; };

// its facade (426): m² of the outside walls — the masonry, the lintels, the slabs' edges, the ring beam, the gables — and the materials of the
// plastered insulation at the game's prices (the boards cut at the openings, the mesh lapped, the reveals: FAC_M2 a m², against the crew's own work, ± 10 %)
export const FAC_M2 = 37;
export function facadeOf(p) {
  if (p._fac) return p._fac; const F = floorsOf(p), n = F.length, per = 2 * (p.a + p.b), out = (q) => !q.startsWith('i'); let v = 0;
  for (const q of courses(p)) if (out(q.side)) v += (q.b - q.a) / 1000 * 0.253;
  for (const f of F) for (const o of f.ops) if (out(o.side) && lintelRow(o) < f.courses) v += (o.w + 500) / 1000 * 0.253;
  v += 4 * 0.15 * 0.253 * F.reduce((s, f) => s + f.courses, 0) + per * (0.2 * (n - 1) + (p.belt ? 0.25 : 0));
  // (the gables: of an L-shaped house one on each wing's free end; a mono-pitch roof — both sides and the high wall)
  const t = Math.tan((p.roof.pitch || 35) * Math.PI / 180), b = Math.min(p.a, p.b), a = Math.max(p.a, p.b); if (p.roof.style === 'gable') v += p.notch ? (p.b - p.notch.d) ** 2 / 4 * t * 1 + (p.a - p.notch.w) ** 2 / 4 * t : b * b / 2 * t; if (p.roof.style === 'mono') v += b * b * t + a * b * t;
  return (p._fac = { area: v, mat: Math.round(v * FAC_M2 / 10) * 10 });
}

// ---- drawn: the face to the street and the plans of its floors, with their sizes ------------------------------------------
const ru = (v) => String(v).replace('.', ',');
export function sketch(p, en = false) {
  const n = p.storeys || 1, k = 170 / 12.8, cx = 100, w = p.a * k, st = p.roof.style, f = (v) => v.toFixed(1), H = 2.98 * k, rh = st === 'flat' ? 0.5 * k : st === 'mono' ? p.b * 0.2 * k : Math.min(2.8, p.b * (st === 'hip' ? 0.25 : 0.33)) * k, top = 8 + rh, base = top + H * n, e = 0.5 * k, x0 = cx - w / 2, m = en ? 'm' : 'м', F = floorsOf(p).slice(0, n);
  // (the face: seen from the street its left is the plan's right — the door where it is seen)
  const cls = (o) => (/^(door|gar)/.test(o.key || '') ? 'dr' : 'gl');
  const face = F.map((fl, i) => fl.ops.filter((o) => o.side === 'n').map((o) => { const x = cx - o.at * k - o.w / 2000 * k, y = base - i * H - ((o.sill || 0) + o.h) / 1000 * k, W1 = o.w / 1000 * k, Hh = o.h / 1000 * k; return `<rect x="${f(x)}" y="${f(y)}" width="${f(W1)}" height="${f(Hh)}" class="${cls(o)}"/>`; }).join('') + (i ? `<path d="M${f(x0)} ${f(base - i * H)}h${f(w)}v-1.4h${f(-w)}z" class="sl"/>` : '')).join('');
  const roof = st === 'flat' ? `M${f(x0)} ${f(top)}v${f(-rh)}h${f(w)}v${f(rh)}z` : st === 'hip' ? `M${f(x0 - e)} ${f(top)}L${f(x0 + p.b * k * 0.4)} ${f(top - rh)}H${f(x0 + w - p.b * k * 0.4)}L${f(x0 + w + e)} ${f(top)}z` : `M${f(x0 - e)} ${f(top)}V${f(top - rh)}H${f(x0 + w + e)}V${f(top)}z`;
  // (the plans: the ground floor and the one over it side by side; the stair hatched)
  const two = n > 1, q = two ? 92 / Math.max(p.a, 9.5) : k * 0.94, pw = p.a * q, ph = p.b * q, py = base + 14, t = 0.3 * q, plan = (fl, X) => { const sx = (v) => X + (p.a / 2 - v) * q, sy = (v) => py + (p.b / 2 - v) * q; return wallLines(p, fl.inner).map((L) => { const c0 = L.face + Math.min(0, L.inn * 0.3), [A0, A1, B0, B1] = L.X ? [L.lo, L.hi, c0, c0 + 0.3] : [c0, c0 + 0.3, L.lo, L.hi], r = (a0, a1, b0, b1, c) => `<rect x="${f(sx(a1))}" y="${f(sy(b1))}" width="${f((a1 - a0) * q)}" height="${f((b1 - b0) * q)}" class="${c}"/>`; return r(A0, A1, B0, B1, 'wl') + fl.ops.filter((o) => o.side === L.id).map((o) => { const a = o.at - o.w / 2000, b = o.at + o.w / 2000; return L.X ? r(a, b, B0, B1, o.key ? cls(o) : 'vd') : r(A0, A1, a, b, o.key ? cls(o) : 'vd'); }).join(''); }).join('') + (two && p.well ? (() => { const [a0, b0, a1, b1] = p.well, X1 = a1 - a0 > b1 - b0, c = 8; return Array.from({ length: c }, (_, i) => (X1 ? `<rect x="${f(sx(a0 + (a1 - a0) * (i + 1) / c))}" y="${f(sy(b1))}" width="${f((a1 - a0) * q / c - 0.8)}" height="${f((b1 - b0) * q)}" class="stp"/>` : `<rect x="${f(sx(a1))}" y="${f(sy(b0 + (b1 - b0) * (i + 1) / c))}" width="${f((a1 - a0) * q)}" height="${f((b1 - b0) * q / c - 0.8)}" class="stp"/>`)).join(''); })() : ''); };
  void t;
  const lab = (x, s) => `<text x="${f(x)}" y="${f(py + ph + 11)}">${s}</text>`, size = `${en ? p.a : ru(p.a)} × ${en ? p.b : ru(p.b)} ${m}`;
  return `<svg class="pr-svg" viewBox="0 0 200 ${f(py + ph + 16)}" aria-hidden="true"><path d="M6 ${f(base)}h188v1.5h-188z" class="gr"/><rect x="${f(x0)}" y="${f(top)}" width="${f(w)}" height="${f(H * n)}" class="wl"/><path d="${roof}" class="${st === 'flat' ? 'wl' : 'rf'}"/>${face}
    ${two ? plan(F[0], 50 - pw / 2) + plan(F[1], 150 - pw / 2) + lab(50, en ? 'floor 1' : '1 этаж') + lab(150, n > 2 ? (en ? 'floors 2, 3' : '2 и 3 этаж') : en ? 'floor 2' : '2 этаж') : plan(F[0], 100 - pw / 2) + lab(100, size)}</svg>`;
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
  const t = app.terrain; let work = wallUnits(app.objects).length + app.objects.all('form').length; for (let i = 0; i < t.conc.length && !work; i += 3) if (t.conc[i] > 0.02 * M) work = 1;
  return work ? { why: 'started' } : { x: 0, z: 0.4 * M, outline: null };
}
