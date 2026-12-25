import { MODEL_SCALE } from '../config.js';
import { PRICE } from './budget.js';
import { DECKS, deckRing, pitRect, poolBelts, faces, cellsOf as coatCells } from '../world/pool.js';
import { PLANTS, spotsOf } from '../world/plants.js';
import { areaOf } from '../world/lawn.js';
import { PATH, lengthOf } from '../world/garden.js';
import { bays2 } from '../world/fence2.js';
import { lengthMm } from '../world/fence.js';
import { planOf, leftOf } from '../world/blind.js';

// What stands on the plot besides the house, for its buyer (the owner, 2026-12-23: «забор, бассейн и остальное — учитывай и накидывай 50 % от затрат (материалы + работа
// дорогой бригады); если строить самому, выручка больше»): read off the records as they are now — what was put up and taken away again is not paid for. The materials —
// by the till's own prices (budget.js), what goes into the ground (the pit, the beds) by its sizes; the work — as a good crew would charge, done by hand it is the player's.
export const YARD_K = 1.5;
const M1 = MODEL_SCALE, clamp = (v) => Math.max(0, Math.min(1, v || 0));
// a good crew's work (USD): a metre of fence (crews.js), m² of water, of a deck, of a path, of a lawn, of a blind area, a plant by its size, a lamp
export const WORK = { fence: 38, pool: 80, deck: 15, path: 27, turf: 4, seed: 2, blind: 28, tree: 60, bush: 15, flower: 8, pot: 5, lamp: 35, porch: 90, canopy: 120, number: 25 };
export const YARD_NAMES = { fence: ['Забор', 'Fence'], pool: ['Бассейн', 'Pool'], path: ['Дорожки', 'Paths'], lawn: ['Газон', 'Lawn'], plants: ['Деревья и кусты', 'Trees and shrubs'], lights: ['Светильники', 'Lamps'], blind: ['Отмостка', 'Blind area'], porch: ['Крыльцо и козырёк', 'Porch and canopy'] };

export function yardOf(app) {
  const O = app.objects, sum = {}, B = app.budget;
  const put = (k, mat, work) => { if (!(mat + work > 0)) return; const q = (sum[k] ||= { mat: 0, work: 0 }); q.mat += mat; q.work += work; };
  // (the till's price of a record as if it were put in whole now; was — of what it has more than this)
  const till = (r, was = null) => { let v = 0; B._priceRec(r.type, was, r, (usd) => { if (usd > 0) v += usd; }); return v; };
  const each = (type, f) => { for (const r of O.all(type)) try { f(r); } catch (e) { console.warn('yard', type, e); } };
  each('fence', (r) => {
    const P = r.pegs || [], n = P.length; if (!n) return; const bays = Math.max(1, n - 1 - (r.gates || []).length);
    const share = 0.35 * P.filter((q) => q.post).length / n + 0.15 * P.reduce((s, q) => s + clamp(q.fill), 0) / n + 0.5 * clamp((r.filled || []).length / bays);
    put('fence', till(r), WORK.fence * lengthMm(r) / 1000 * share);
  });
  each('pool', (r) => {
    const [a, b, c, d] = pitRect(r), pit = (c - a) * (d - b) / 1e6, F = poolBelts(app, r), cast = (q) => (q ? clamp(q.stripped || q.set ? 1 : q.fill) : 0); let mat = till(r);
    for (const q of [F.floor, F.wall]) if (q) mat += till(q) + till(q, { ...q, lv: q.lv.map(() => 0) });
    for (const q of O.all('cage')) if (q.poolId === r.id) mat += till(q);
    if (F.floor) mat += pit * (1.85 * PRICE.haul + 0.2 * PRICE.gravel + 0.1 * PRICE.concrete);
    if (r.filled) mat += (pit - (r.L + 500) * (r.W + 500) / 1e6) * 0.45 * PRICE.sand;   // (what the pit's crumbled sides have not filled: against the till, ± 10 %)
    const tile = (r.tile || []).join(''), coat = (r.proof || []).join(''), part = (s) => (s ? [...s].filter((x) => x !== '0').length / s.length : 0);
    put('pool', mat, WORK.pool * r.L * r.W / 1e6 * (0.3 * cast(F.floor) + 0.3 * cast(F.wall) + 0.1 * part(coat) + 0.25 * part(tile) + 0.05 * part((r.cope || []).join(''))));
    if (r.deck && r.base) { const A = deckRing(r, r.base.w || 1500).reduce((s, z) => s + (z[2] - z[0]) * (z[3] - z[1]), 0) / 1e6; put('pool', DECKS[r.base.key]?.base === 'slab' ? A * 0.1 * PRICE.concrete : 0, WORK.deck * A); }
  });
  each('path', (r) => {
    const d = r.done || {}, A = lengthOf(r) * M1 * r.W / 1000; put('path', till(r) + (d.pave ? A * (PATH.dig * PRICE.haul + PATH.grav * PRICE.gravel + PATH.sand * PRICE.sand) / 1000 : 0), WORK.path * A * (0.35 * !!d.kerb + 0.1 * !!d.geo + 0.55 * !!d.pave));
  });
  each('lawn', (r) => { const d = r.done || {}; put('lawn', till(r) + (d.soil ? (0.1 * PRICE.lawn.soil + (r.strip || 0) / 1000 * PRICE.haul) * areaOf(r.poly) * M1 * M1 : 0), (r.how === 'seed' ? WORK.seed : WORK.turf) * areaOf(r.poly) * M1 * M1 * (0.5 * !!d.soil + 0.5 * !!d.grass)); });
  each('plant', (r) => { const K = PLANTS[r.kind]; if (!K) return; const lamp = !!K.glow; put(lamp ? 'lights' : 'plants', till(r), (lamp ? WORK.lamp : WORK[K.grp] || WORK.bush) * spotsOf(r).length); });
  each('flight', (r) => put('lights', till(r), WORK.lamp));
  each('blind', (r) => { const A = planOf(r).cells.size * 0.01, on = (k) => 1 - leftOf(r, k), g = on('geo'), m = on('mesh'), f = on('fin'); put('blind', A * (PRICE.blindM2 * (g + m + f) + 5.5 * f), WORK.blind * A * (0.3 * g + 0.2 * m + 0.5 * f)); });
  each('porch', (r) => { const d = r.done || {}; put('porch', till(r), WORK.porch * (r.D || 1200) * (r.W || 1600) / 1e6 * (0.3 * !!d.form + 0.3 * !!d.conc + 0.4 * !!d.tile)); });
  each('canopy', (r) => put('porch', till(r), WORK.canopy)); each('number', (r) => put('porch', till(r), WORK.number));
  // what a buyer finds wrong on the plot (null — nothing to judge by): the fence's posts, the pool's coats under its mosaic, the fabric under the pavers
  const q = {}, fences = O.all('fence').filter((r) => (r.pegs || []).some((e) => e.post)), pools = O.all('pool').filter((r) => (r.tile || []).join('').replace(/0/g, '')), paved = O.all('path').filter((r) => r.v === 2 && r.done?.pave);
  try {
    if (fences.length) { q.thin = !fences.some((r) => r.pegs.some((e) => e.post && e.post.a < 60)); const hung = fences.flatMap((r) => bays2(r).filter((b) => b.gate >= 0)); if (hung.length) q.hinge = !hung.some((b) => [b.a, b.b].some((e) => e.post && e.post.a < 80)); }
    if (pools.length) q.coat = pools.every((r) => { const n = faces(r).reduce((s, f) => { const [a, b] = coatCells(f); return s + a * b; }, 0); return [...(r.proof || []).join('')].filter((c) => c >= '2').length >= n * 0.8; });
    if (paved.length) q.geo = paved.every((r) => r.done.geo || (r.geo || []).reduce((s, [a, b]) => s + Math.abs(b - a), 0) > 0.9 * lengthOf(r) * M1 * 1000);
  } catch (e) { console.warn('yard rules', e); }
  const items = Object.keys(YARD_NAMES).filter((k) => sum[k]).map((k) => ({ k, mat: Math.round(sum[k].mat), work: Math.round(sum[k].work) })), all = (f) => items.reduce((s, q) => s + q[f], 0);
  return { items, q, mat: all('mat'), work: all('work') };
}
// what the buyer pays for it (the owner, 2026-12-23: «за благоустройство тоже нужно платить, нужно найти компромисс»): the whole × 1.5 while it is under half the
// price of the house itself; what goes over it — × 1.15 (the owner, 435: with the materials alone back the pool took money away from a fence and a garden).
// A mistake takes a quarter off the thing it is in. → { items: [{ k, usd }], usd, off, limit, full }
export const YARD_LIMIT = 0.5, YARD_OVER = 1.15, YARD_BAD = 0.25, YARD_RULES = { thin: 'fence', hinge: 'fence', coat: 'pool', geo: 'path' };
export function yardPay(y, house, q = y?.q || {}) {
  const limit = Math.round(Math.max(0, house) * YARD_LIMIT / 10) * 10, r10 = (v) => Math.round(v / 10) * 10; if (!y?.items.length) return { items: [], usd: 0, off: 0, limit, full: 0 };
  const F = y.items.reduce((s, i) => s + (i.mat + i.work) * YARD_K, 0), k = F > limit ? limit / F : 1, items = y.items.map((i) => ({ k: i.k, usd: r10((i.mat + i.work) * (YARD_K * k + YARD_OVER * (1 - k))) }));
  const off = r10(items.reduce((s, i) => s + i.usd * Math.min(0.5, YARD_BAD * Object.keys(YARD_RULES).filter((e) => YARD_RULES[e] === i.k && q[e] === false).length), 0));
  return { items, off, usd: items.reduce((s, i) => s + i.usd, 0) - off, limit, full: r10(F) };
}
