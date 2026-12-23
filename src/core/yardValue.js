import { MODEL_SCALE } from '../config.js';
import { PRICE } from './budget.js';
import { DECKS, deckRing, pitRect, poolBelts } from '../world/pool.js';
import { PLANTS, spotsOf } from '../world/plants.js';
import { areaOf } from '../world/lawn.js';
import { PATH, lengthOf } from '../world/garden.js';
import { lengthMm } from '../world/fence.js';
import { planOf, leftOf } from '../world/blind.js';

// What stands on the plot besides the house, for its buyer (the owner, 2026-12-23: «забор, бассейн и остальное — учитывай и накидывай 50 % от затрат (материалы + работа
// дорогой бригады); если строить самому, выручка больше»): read off the records as they are now — what was put up and taken away again is not paid for. The materials —
// by the till's own prices (budget.js), what goes into the ground (the pit, the beds) by its sizes; the work — as a good crew would charge, done by hand it is the player's.
export const YARD_K = 1.5;
const M1 = MODEL_SCALE, clamp = (v) => Math.max(0, Math.min(1, v || 0));
// a good crew's work (USD): a metre of fence (crews.js), m² of water, of a deck, of a path, of a lawn, of a blind area, a plant by its size, a lamp
export const WORK = { fence: 38, pool: 150, deck: 27, path: 27, turf: 4, seed: 2, blind: 28, tree: 60, bush: 15, flower: 8, pot: 5, lamp: 35, porch: 90, canopy: 120 };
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
    if (F.floor) mat += pit * (1.85 * PRICE.haul + 0.2 * PRICE.gravel);
    const tile = (r.tile || []).join(''), coat = (r.proof || []).join(''), part = (s) => (s ? [...s].filter((x) => x !== '0').length / s.length : 0);
    put('pool', mat, WORK.pool * r.L * r.W / 1e6 * (0.3 * cast(F.floor) + 0.3 * cast(F.wall) + 0.1 * part(coat) + 0.25 * part(tile) + 0.05 * part((r.cope || []).join(''))));
    if (r.deck && r.base) { const A = deckRing(r, r.base.w || 1500).reduce((s, z) => s + (z[2] - z[0]) * (z[3] - z[1]), 0) / 1e6; put('pool', DECKS[r.base.key]?.base === 'slab' ? A * 0.1 * PRICE.concrete : 0, WORK.deck * A); }
  });
  each('path', (r) => {
    const d = r.done || {}, A = lengthOf(r) * M1 * r.W / 1000; put('path', till(r) + (d.pave ? A * (PATH.dig * PRICE.haul + PATH.grav * PRICE.gravel + PATH.sand * PRICE.sand) / 1000 : 0), WORK.path * A * (0.35 * !!d.kerb + 0.1 * !!d.geo + 0.55 * !!d.pave));
  });
  each('lawn', (r) => { const d = r.done || {}; put('lawn', till(r), (r.how === 'seed' ? WORK.seed : WORK.turf) * areaOf(r.poly) * M1 * M1 * (0.5 * !!d.soil + 0.5 * !!d.grass)); });
  each('plant', (r) => { const K = PLANTS[r.kind]; if (!K) return; const lamp = !!K.glow; put(lamp ? 'lights' : 'plants', till(r), (lamp ? WORK.lamp : WORK[K.grp] || WORK.bush) * spotsOf(r).length); });
  each('flight', (r) => put('lights', till(r), WORK.lamp));
  each('blind', (r) => { const A = planOf(r).cells.size * 0.01, on = (k) => 1 - leftOf(r, k), g = on('geo'), m = on('mesh'), f = on('fin'); put('blind', A * (PRICE.blindM2 * (g + m + f) + 5.5 * f), WORK.blind * A * (0.3 * g + 0.2 * m + 0.5 * f)); });
  each('porch', (r) => { const d = r.done || {}; put('porch', till(r), WORK.porch * (r.D || 1200) * (r.W || 1600) / 1e6 * (0.3 * !!d.form + 0.3 * !!d.conc + 0.4 * !!d.tile)); });
  each('canopy', (r) => put('porch', till(r), WORK.canopy));
  const items = Object.keys(YARD_NAMES).filter((k) => sum[k]).map((k) => ({ k, mat: Math.round(sum[k].mat), work: Math.round(sum[k].work), usd: Math.round((sum[k].mat + sum[k].work) * YARD_K / 10) * 10 })).filter((q) => q.usd > 0), all = (f) => items.reduce((s, q) => s + q[f], 0);
  return { items, mat: all('mat'), work: all('work'), usd: all('usd') };
}
