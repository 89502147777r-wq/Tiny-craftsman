import * as THREE from 'three';
import { MODEL_SCALE, TRAY } from '../config.js';
import { LANG } from '../i18n/i18n.js';
import { slot, chooseSlot, clearSlot, saveHome, clearHomes } from './storage.js';
import { bakeHome } from '../world/homeBake.js';
import { homesOf, standing, lotOf } from '../world/homes.js';
import { HOME_LOTS, homeLot, lotPlace, cars } from '../world/street.js';
import { check } from './levelChecks.js';
import { YARD_NAMES, yardPay } from './yardValue.js';
import { OPTS, optOf, yardMat } from './crewYard.js';
import { CREWS, pic, wagesOf, wageOf, facadeWage } from './crews.js';
import { ownPlan, plansOf, siteForOwn, bareRects, bareStrips, sizeOut, stripOutline, bears, tidy, limitsOf, DEF } from './ownPlan.js';
import { secOf, projectsOf, projectOf, siteFor, materials, materialParts, sketch, areaOf, needOf, projectBy, facadeOf, hangOf, FAC_M2 } from './projects.js';
import { JOB_SLOT, JOB_KINDS, JOB_NAMES, JOB_RULES, jobOf, checkJob, payOf, seedJob, endsOf, FRONT } from './jobs.js';

// The two ways to play (the owner, 2026-12-22: «сделай 2 режима — свободная стройка и карьера»; «симулировать игру девелопера: сначала
// маленький домик построил и продал … и постепенно всё больше»):
//   free building — the project as it always was, no money, no tasks;
//   the career — one account: a plot bought, a house built on it with the money left, handed over, sold; the profit buys the next plot, a
//     bigger house on it. One site at a time: while it goes on the money is the site's budget; sold, it is the account's (localStorage).
//   short jobs for the neighbours (jobs.js) — any time, beside the house: a plot of their own (the slot j1), the materials' money from the
//     client, the pay to the account — or, while a house is being built, to its budget (career().pending, then a 'wage' record there).
// Every site has a plot of its own (storage.js: slots); the free building is never touched. What is done is read off the plot
// (levelChecks.js); the order is advised, nothing is locked. Three stars: the house stands; built right; within the plan of the costs.
const L = (ru, en) => (LANG === 'en' ? en : ru);
const M = 1 / MODEL_SCALE, usd = (v) => `$${Math.round(v).toLocaleString('en-US')}`;

export const START = 30000;   // the money to begin with
// what a buyer pays for what a house cost — the more, the bigger and the finer it is (the owner, 2026-12-22: «чем дом больше, тем больше с него заработок»: one storey
// 27 → 45 thousand, two 32 → 55–60, a fine villa 37 → 80–100)
// (426, the owner's word to a table of all the projects: that is for a house with its facade; a bare shell goes for less — × 1.5, 1.6, 1.8, a villa 2)
export const saleK = (p, fac = false) => (p.secs ? [1.8, 2.05] : p.villa ? [2, 2.4] : [[1.5, 1.67], [1.6, 1.8], [1.8, 2.05]][(p.storeys || 1) - 1])[fac ? 1 : 0];
// the orders: the plot, the size for one built by hand with no project (area, windows), what is offered (projects.js); after the last — the last again
const ORDERS = [
  { size: [6, 8], area: [40, 62], windows: 3, lot: 10000, plan: 18000, what: ['Одноэтажный дом', 'A one-storey house'] },
  { size: [7, 10], area: [62, 84], windows: 4, lot: 14000, plan: 24000, what: ['Дом в один или два этажа', 'A house of one or two storeys'] },
  { size: [8, 11], area: [62, 104], windows: 5, lot: 18000, plan: 29000, what: ['Двухэтажный дом', 'A two-storey house'] },
  { size: [8, 11], area: [62, 104], windows: 5, lot: 24000, plan: 32000, what: ['Дом в два или три этажа', 'A house of two or three storeys'] },
  { size: [8, 11], area: [62, 104], windows: 5, lot: 30000, plan: 32000, what: ['Трёхэтажный дом', 'A three-storey house'] },
  { size: [18.3, 9], area: [140, 180], windows: 12, lot: 45000, plan: 75000, what: ['Таунхаусы: три секции в ряд', 'Town houses: three sections in a row'] },
];
// (434, the owner: a plot is chosen among those open — n: the plot's number in the career, its slot and its place on the street; k: its class, the row above.
// A house finished opens the next class; an unfinished one sold does not. A career from before: the class was the number)
// (446: the row — after five houses finished and sold; it may not be bought before, whatever money there is)
const kMax = ORDERS.length, ROW = kMax, k0 = (n) => Math.min(n, ROW - 1);
export const rowOpen = (c) => c.sold.filter((q) => !q.raw).length >= 5;
export const openTo = (c) => (rowOpen(c) ? ROW : Math.min(ROW - 1, c.top || k0(c.n)));
const kOf = (n) => { const c = career(), q = c.sold.find((e) => e.n === n); return n === c.n ? Math.min(c.k || k0(n), kMax) : q?.k || k0(n); };
export function orderOf(n, k = kOf(n)) {
  const o = ORDERS[k - 1], [a, b] = o.size;
  return { ...o, n, k, id: n === 1 ? 'l1' : `c${n}`, place: 'street', name: ['Улица', 'Street'], need: { area: o.area, high: 2.4, masonry: Math.round((a + b) * 1.15), windows: o.windows } };
}
// what a project's house is sold for: the plot, the materials, a good crew's wages × its class (a cheaper crew, one's own hands — the rest is the player's)
export const costOf = (d, p, fac = false) => d.lot + materials(p) + wagesOf(p) + (fac ? facadeOf(p).mat + facadeWage(p) : 0);
export const saleOf = (d, p, fac = false) => Math.round(costOf(d, p, fac) * saleK(p, fac) / 10) * 10;
// (445) the empty lots of the street, and which of them a class of plot is offered on: the lot bought is where the house will stand when it is sold.
// With most of them built up two classes may be offered on one
export const freeLots = (c) => { const on = new Set(standing(c.sold).map((q) => q.lot)); return HOME_LOTS.map((_, i) => i).filter((i) => !on.has(i)); };
export const lotFor = (c, k) => { const L = freeLots(c); return L[(k - 1) % L.length]; };
const nOf = (slotName) => (slotName === 'l1' ? 1 : +(/^c(\d+)$/.exec(slotName)?.[1] || 0));
const SOON = [{ img: 'lake', name: ['У озера', 'By the lake'], what: ['Дома с террасой', 'Houses with a terrace'] }, { img: 'snow', name: ['Зимний парк', 'Winter park'], what: ['Тёплые дома в два этажа', 'Warm two-storey houses'] }];
// what a buyer pays: by the project; with none — as for the plot's simplest house, by the area; each mistake takes 4 % off the house (434, the owner:
// an eighth before — a cheap crew was a trap on every house)
export const FAULT = 0.04;
// what stands on a plot with no project (436, the owner: «строить произвольные строения сам и продавать их» → «Делай»; homeValue.js reads it off the plot): each
// building finished — its materials and a good crew's work × its class, as a project's; no more than a square metre goes for in this place (CEIL: a finished
// house with a facade; bare — four fifths; and START_UP: a small one costs more a metre) — else a plot filled with concrete would sell best; not finished — × 1.5
// while it has cost less than RAWMAX plots (a foundation alone: 0.7), over that the materials back. The plot is marked up too as far as it is built on.
export const CEIL = [1050, 1150, 1250, 1350, 1450, 1550], START_UP = 4000, RAWMAX = [0.7, 4];
const classOf = (b, fac) => saleK({ villa: b.villa, storeys: Math.min(3, b.storeys) }, fac), capOf = (d, b, fac) => (b.area * CEIL[(d.k || 1) - 1] * (fac ? 1 : 0.8)) + START_UP, r10 = (v) => Math.round(v / 10) * 10;
export function ownPrice(d, st, fac = !!st.facade?.ok) {
  const V = st.own, area = V.items.reduce((s, b) => s + (b.ok ? b.area : 0), 0), facUsd = fac ? (st.facade?.area || 0) * (FAC_M2 + CREWS.facade.rate[1]) : 0, main = V.items.find((b) => b.ok); let raw = 0;
  const list = V.items.map((b) => {
    if (!b.ok) { const lim = Math.max(0, d.lot * RAWMAX[b.empty ? 0 : 1] - raw), m = Math.min(b.cost, lim); raw += b.cost; const v = m * RAW + (b.cost - m) * (b.matSum / (b.cost || 1)), cap = b.shut ? capOf(d, { area: b.shut }, false) : Infinity; return { b, usd: Math.min(v, cap) }; }
    const v = (b.cost + (b === main ? facUsd : 0)) * classOf(b, fac), cap = capOf(d, b, fac); return { b, usd: Math.min(v, cap), over: v > cap * 1.005 };
  });
  if (main) { const built = V.items.reduce((s, b) => s + (b.ok ? b.cost : 0), 0); list[0].usd += d.lot * (classOf(main, fac) - 1) * Math.min(1, built / (1.5 * d.lot)); }
  for (const q of list) q.usd = r10(q.usd); const house = list.reduce((s, q) => s + q.usd, 0), bad = Object.values(st.q).filter((v) => v === false).length, off = r10(house * Math.min(0.6, bad * FAULT)), Y = yardPay(st.yard, house, st.yq);
  return { own: true, list, area, house, bad, off, fac, lot: d.lot, yard: Y.usd, Y, total: d.lot + house - off + Y.usd };
}
// what is built beside a project's house (a garage, a second house), or on to it: its materials and work × 1.5
export function besides(d, st, p) {
  if (!st.own || p?.cx == null) return 0; let v = 0, raw = 0;
  for (const b of st.own.items) {
    const home = Math.abs(b.x * MODEL_SCALE - p.cx) < p.a / 2 + 0.3 && Math.abs(b.z * MODEL_SCALE - p.cz) < p.b / 2 + 0.3, c = !home ? b.cost : b.ok && b.area > areaOf(p) + 6 ? Math.max(0, b.cost - (materials(p) + wagesOf(p)) * 1.03) : 0; if (!c) continue;
    if (b.ok) v += Math.min(c * RAW, home ? Infinity : capOf(d, b, true)); else { const m = Math.min(c, Math.max(0, d.lot * RAWMAX[b.empty ? 0 : 1] - raw)); raw += c; v += m * RAW + (c - m) * (b.matSum / (b.cost || 1)); }
  }
  return r10(v);
}
export function priceOf(d, st, p = null, fac = !!st.facade?.ok) {
  if (!p && st.own?.items.length) return ownPrice(d, st, fac);
  const base = p || projectsOf(d.k)[0], area = p ? areaOf(p) : Math.min(d.area[1], st.plan || d.size[0] * d.size[1]), full = p ? saleOf(d, p, fac) : Math.round((saleOf(d, base, fac) - d.lot) * area / areaOf(base) + d.lot), house = full - d.lot, bad = Object.values(st.q).filter((v) => v === false).length, off = Math.round(house * Math.min(0.6, bad * FAULT) / 10) * 10;
  const Y = yardPay(st.yard, house, st.yq), more = besides(d, st, p); return { area, house, more, bad, off, fac, lot: d.lot, yard: Y.usd, Y, total: d.lot + house + more - off + Y.usd };
}
// a house sold unfinished (the owner, 2026-12-23): another builder takes it over — the plot and what the work done has cost (its materials, a
// good crew's wages), stage by stage, × 1.5 (his number, 430); a mistake takes its share off here too. Always less than the house finished: there the plot is marked up as well
export const RAW = 1.5;
export function rawPriceOf(d, st, p = null) {
  if (!p && st.own?.items.length) return { ...ownPrice(d, st), raw: true };
  const base = p || projectsOf(d.k)[0], area = p ? areaOf(p) : Math.min(d.area[1], st.plan || d.size[0] * d.size[1]), m = materialParts(base), w = wageOf(base), done = (k) => (st[k].ok || (k !== 'mark' && st.todo && !st.todo.includes(k)) ? 1 : st[k].k), f = st.facade?.k || 0;
  const cost = ['earth', 'found', 'walls', 'roof', 'open'].reduce((s, k) => s + (m[k] + w[k]) * done(k), 0) * (p ? 1 : area / areaOf(base)) + f * (facadeOf(base).mat + facadeWage(base)), house = Math.round(cost * RAW / 10) * 10, bad = Object.values(st.q).filter((v) => v === false).length, off = Math.round(house * Math.min(0.6, bad * FAULT) / 10) * 10;
  const Y = yardPay(st.yard, house, st.yq), more = besides(d, st, p); return { raw: true, area, house, more, bad, off, fac: f >= 1, lot: d.lot, yard: Y.usd, Y, total: d.lot + house + more - off + Y.usd };
}
// (jobs: { kind: how many done }, job: the one on hand { kind, lv, done: { pay, stars } }, pending: earned, not yet on the site)
// the career: { cash, n (the order that is on or next), site: { before } | null, sold: [{ n, price, profit, stars }] }
const CK = 'tc-career';
// (the plot offered first: the best one open that its simplest house with a crew can be paid for; else the cheapest)
const plotFor = (cash, top) => { for (let k = top; k > 1; k--) { const p = projectsOf(k)[0]; if (ORDERS[k - 1].lot + materials(p) + wagesOf(p) <= cash) return k; } return 1; };
export function career() { try { const c = JSON.parse(localStorage.getItem(CK)); if (c && c.cash != null) return c; } catch { /* none yet */ } return { cash: START, n: 1, site: null, sold: [] }; }
const keep = (c) => { try { localStorage.setItem(CK, JSON.stringify(c)); } catch { /* private mode */ } return c; };
// the stages: [key, name, what to do, the menu's group it is done in, the rules that go with it]
const STAGES = [
  ['mark', ['Разметка', 'Setting out'], ['Прямоугольник по размеру дома. Дальше по нему пойдут яма, доски и бетон.', 'A rectangle the size of the house. The pit, the boards and the concrete follow it.'], 'mark', []],
  ['earth', ['Котлован и подушка', 'Pit and bed'], ['Снимите 35 см земли внутри контура. Насыпьте 15 см песка и 10 см щебня, пройдите виброплитой.', 'Take off 35 cm of soil inside the outline. Put in 15 cm of sand and 10 cm of gravel, go over it with the plate compactor.'], 'earth', ['compact']],
  ['found', ['Фундамент', 'Foundation'], ['Доски по контуру, каркас из арматуры, потом бетон слоем 25 см.', 'Boards round the outline, a cage of rebar, then 25 cm of concrete.'], 'found', ['rebar']],
  ['walls', ['Стены', 'Walls'], ['Купите поддоны газоблока. Раскатайте гидроизоляцию по бетону, затем кладите 11 рядов со сдвигом швов. Над окнами и дверью нужны перемычки.', 'Buy pallets of blocks. Roll out the damp-proof course on the concrete, then lay 11 courses, the joints staggered. Lintels go over the windows and the door.'], 'walls', ['dpc', 'bond', 'lintel']],
  ['roof', ['Крыша', 'Roof'], ['По верху стен залейте армопояс с каркасом. Потом скатная крыша снизу вверх: от мауэрлата до листа, под листом мембрана. Или плита с плоской кровлей.', 'Cast a ring beam with its cage on top of the walls. Then a pitched roof from the wall plate up to the sheets, a membrane under them. Or a slab with a flat roof.'], 'roofG', ['belt', 'memb']],
  ['open', ['Окна и дверь', 'Windows and door'], ['Дверь и окна.', 'The door and the windows.'], 'winG', ['foam']],
];
const RULES = {
  base: [['Фундамент под стенами', 'Foundation under the walls'], ['Стены стоят прямо на земле: просядут и лопнут', 'The walls stand on bare ground: they will settle and crack']],
  compact: [['Подушка уплотнена', 'The bed is compacted'], ['Рыхлая подушка просядет, по стенам пойдут трещины', 'A loose bed settles, and the walls crack']],
  rebar: [['Каркас в бетоне', 'Rebar in the concrete'], ['Плита без арматуры лопнет при первой осадке', 'A slab without rebar cracks as soon as it settles']],
  dpc: [['Гидроизоляция под стеной', 'Damp-proof course under the walls'], ['Без неё стена тянет воду из бетона: сырость и плесень внизу', 'Without it the wall draws water from the concrete: damp and mould']],
  bond: [['Швы вразбежку', 'Joints staggered'], ['Шов над швом — готовая трещина', 'A joint over a joint is a crack waiting']],
  lintel: [['Перемычки над проёмами', 'Lintels over the openings'], ['Блоки над окном ничем не держатся', 'Nothing holds the blocks over the window']],
  ...JOB_RULES,
  coat: [['Гидроизоляция чаши в 2 слоя', 'Two coats of waterproofing in the pool'], ['Одного слоя мало: бассейн потечёт под мозаикой', 'One coat is not enough: the pool will leak behind the mosaic']],
  geo: [['Геотекстиль под дорожкой', 'Geotextile under the path'], ['Щебень уйдёт в землю, плитка просядет', 'The stone will sink into the soil and the pavers will settle']],
  fmesh: [['Сетка под штукатуркой', 'Mesh under the plaster'], ['Без сетки штукатурка трескается по стыкам утеплителя', 'Without it the plaster cracks along the joints of the boards']],
  foam: [['Швы окон запенены', 'The windows foamed in'], ['Из щели дует, на откосах появится плесень', 'A draught through the gap, mould on the reveals']],
  memb: [['Мембрана под кровлей', 'A membrane under the sheets'], ['Без неё под листом собирается вода, утеплитель мокнет', 'Without it water gathers under the sheets and the insulation gets wet']],
  belt: [['Армопояс под крышей', 'Ring beam under the roof'], ['Крыша распирает стены, а стянуть их нечем', 'The roof pushes the walls apart and nothing ties them']],
};

// (what is looked at after what, by the client or the buyer: from the ground up)
const WALK = ['base', 'compact', 'rebar', 'dpc', 'bond', 'lintel', 'belt', 'memb', 'foam', ...Object.keys(JOB_RULES), 'fmesh', 'coat', 'geo'];
const FREE = {
  mark: ['Контур любого размера и формы. По нему пойдут яма, доски и бетон. Или возьмите готовый проект.', 'An outline of any size and shape. The pit, the boards and the concrete follow it. Or take a project.'],
  walls: ['Замкнутые стены выше 2 м, из любых блоков или кирпича. Под ними гидроизоляция, над окнами и дверью перемычки.', 'Walls closed all round, over 2 m high, of any blocks or brick. A damp-proof course under them, lintels over the windows and the door.'],
  open: ['Дверь и окна во все проёмы наружных стен. Гаражу хватит ворот.', 'A door, and windows in every opening of the outside walls. For a garage its gate is enough.'],
};
const LACK = { walls: ['замкнутые стены', 'closed walls'], roof: ['крыша', 'a roof'], door: ['дверь', 'a door'], open: ['окна в проёмах', 'windows in the openings'] };
const KIND = { house: ['Дом', 'House'], garage: ['Гараж', 'Garage'], shed: ['Хозпостройка', 'Outbuilding'] };
const STYLES = [['gable', ['Двускатная', 'Gable']], ['hip', ['Вальмовая', 'Hip']], ['mono', ['Односкатная', 'Single pitch']]];   // (a roof for walls laid by hand)
const planName = (p) => `${L(...p.name)}, ${L(String(p.a).replace('.', ','), p.a)} × ${L(String(p.b).replace('.', ','), p.b)} ${L('м', 'm')}`;
const ownName = (b) => (b.empty ? L('Фундамент', 'Foundation') : `${L(...KIND[b.kind])}${b.area ? `, ${b.area.toFixed(0)} ${L('м²', 'm²')}` : ''}${b.storeys > 1 ? `, ${b.storeys} ${L(b.storeys < 5 ? 'этажа' : 'этажей', 'storeys')}` : ''}`);
const OWN_SVG = '<svg class="pr-svg" viewBox="0 0 200 120" aria-hidden="true"><path d="M6 100h188v1.5h-188z" class="gr"/><path d="M22 58h84v42h-84z M126 72h50v28h-50z" class="wl"/><path d="M14 58l50-30 50 30z M120 72v-8h62v8z" class="rf"/><path d="M58 74h14v26h-14z M134 80h34v20h-34z" class="dr"/><path d="M32 68h16v16h-16z M82 68h16v16h-16z" class="gl"/></svg>';
const ROOFS = { gable: ['двускатная крыша', 'a gable roof'], hip: ['вальмовая крыша', 'a hip roof'], mono: ['односкатная крыша', 'a single-pitch roof'], flat: ['плоская крыша', 'a flat roof'] };
const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const star = (on) => `<svg class="lv-star${on ? ' on' : ''}" viewBox="0 0 24 24"><path d="M12 3l2.7 5.8 6.3.8-4.6 4.4 1.2 6.3L12 17.2 6.4 20.3l1.2-6.3L3 9.6l6.3-.8z"/></svg>`;

// (the plot's work begun already: its size, its look are what they are)
const begunOf = (app, kind) => kind !== 'garden' && app.objects.all(kind).length > 0;

export class Levels {
  constructor(app) { this.app = app; this.st = null; this.open = false; this._t = 0; }
  get def() { if (slot() === JOB_SLOT) return jobOf(career().job); const n = nOf(slot()); return n ? orderOf(n) : null; }
  get job() { return slot() === JOB_SLOT; }
  get stages() { return this.def?.stages || STAGES; }
  get lot() { return this.def && !this.job ? this.sold?.lot ?? career().site?.lot ?? 0 : 0; }   // (which place of the street: the houses' numbers go by it)
  get sold() { const d = this.def; return !d ? null : d.job ? career().job?.done || null : career().sold.find((q) => q.n === d.n) || null; }
  get rec() { return this.app.objects.all('level')[0] || null; }
  get on() { return !!this.def && !!this.rec; }
  // (the money, another project, a bare plot — not in the middle of a level: said so, and nothing is lost)
  refuse(what) {
    if (!this.def) return false;
    this.app.ui.toast({ budget: L('Деньги карьеры не меняются. Без денег — в «Свободной стройке»', 'The career\'s money is fixed. Without money — in free building'), import: L('Проект откройте в «Свободной стройке»: здесь идёт карьера', 'Open the project in free building: the career is going on here') }[what]); return true;
  }

  // ---- the level opened: a plot not bought yet, or the task's card --------------------------------
  // (before the first frame: a level's own plot is bare, in its place)
  prepare(fresh) {
    const d = this.def; if (!d) return;
    this.app.homes = Object.assign(() => homesOf(career().sold, d.job ? 0 : d.n), { taken: () => { const c = career(); return d.job || !c.site ? -1 : c.site.lot ?? homeLot(c.n); }, board: () => signParts() });   // (the houses sold before stand on the street — street.js asks for them as it is built)
    if (fresh) { for (const o of this.app.objects.all('outline')) this.app.objects.remove(o.id); this.app.journal.done = []; this.app.journal.undone = []; }
    if (fresh && d.job) {
      seedJob(this.app, d); this.fresh = true;
      this.app.objects.add({ type: 'level', level: d.id, t: this.app.clock }); this.app.objects.add({ type: 'budget', money: d.advance, start: d.advance });
    }
    this.app.settings.backdrop = d.place; this.app.settings.propsSeeded = fresh ? !!d.job : this.app.settings.propsSeeded;
  }
  mount() {
    const ui = document.getElementById('ui');
    if (!this.card) { this.card = h('<button id="task" class="task" data-notr hidden></button>'); ui.append(this.card); this.card.onclick = () => this.show(!this.open); }
    if (!this.panel) { this.panel = h('<section id="task-panel" class="task-panel" data-notr hidden></section>'); ui.append(this.panel); }
    const menu = document.querySelector('#menu .sheet-head');
    if (menu && !document.getElementById('open-levels')) { const b = h(`<div class="buttons lv-open"><button id="open-levels" data-notr>🏠 ${L('Карьера и свободная стройка', 'Career and free building')}</button></div>`); menu.after(b); b.firstElementChild.onclick = () => { document.getElementById('menu').hidden = true; this.choose(); }; }
    if (this.job) { this._jobMount(); return; }
    // (a site begun before there was a career — 421: its money is the account's now)
    if (this.on && !career().site && !this.sold) keep({ ...career(), n: this.def.n, cash: 0, site: { before: (this.app.budget.rec?.start ?? 0) + this.def.lot } });
    if (this.sold) { this.refresh(true); this._board(true); this._soldSheet(); if (!this.sold.home) setTimeout(() => this._keepHome(), 1500); } else if (this.def && !this.rec) this._forSale(); else { this._wages(); this.refresh(true); }
    // (the first start since there are levels: what the game offers, once; not under the tests)
    let seen = true; try { seen = !!localStorage.getItem('tc-levels-seen'); } catch { /* private mode */ }
    if (!seen && !this.def && !navigator.webdriver && !this.app.filmMode) setTimeout(() => this.choose(), 900);
  }

  // ---- the jobs --------------------------------------------------------------------------------------
  _jobMount() {
    this._marks(); this.refresh(true); if (this.sold) { this._paidSheet(); return; }
    if (!this.fresh) return;
    const rig = this.app.rig, f = this.def.job === 'fence';   // (the fence: both marks on a phone's screen, a finger pulls the string from one to the other)
    if (f) rig.setState({ target: [this.def.q.cx * M, 0.05, FRONT + 0.5 * M], yaw: Math.PI - 1.1, pitch: 1, dist: Math.max(31, this.def.q.len * 1.9) * M }); else { rig.setState({ target: [0, 0.1, -M], yaw: Math.PI - 0.45, pitch: 0.55, dist: 31 * M }); rig.goal.dist = 19 * M; }
    if (this.app.shovel) this.app.shovel.root.visible = false; this.app.poke?.();
    this.app.scheduleSave?.(); this.app.saveNow?.(true); this.show(true);
  }
  // (the fence's tool opened on what the stage is about: the string in the hand, the holes, the posts, the rails, the gate)
  _ready() {
    const app = this.app, F = app.wallTool.fence, r = app.objects.all('fence').at(-1), k = this.stages[this.next]?.[0]; if (this.def.job !== 'fence') return;
    const at = { line: 'line', posts: r?.pegs?.some((p) => !p.hole && !p.post) ? 'holes' : 'posts', fill: r?.rails?.length ? 'fill' : 'rails', wicket: 'gate' }[k]; if (!at) return;
    app.settings.f2Layer = at; F.cord = at === 'line' && !r; if (at === 'gate' && !this.def.q.drive) app.settings.gateType = 'wicket'; app.applySettings();
  }
  // (the ends of a client's fence line: a ring and a cross of orange paint on the ground, 1,6 m over — read from as far as the whole line is seen)
  _marks() {
    const app = this.app, d = this.def, want = d?.job === 'fence' && !app.objects.all('fence').length; if (!want === !this.marks) return;
    if (!want) { this._gone(this.marks); this.marks = null; return; }
    const g = (this.marks = new THREE.Group()), m = new THREE.MeshBasicMaterial({ color: 0xff6a13, toneMapped: false }); g.name = 'line-ends';
    for (const [x, z] of endsOf(d)) for (const geo of [new THREE.RingGeometry(0.62 * M, 0.8 * M, 40), new THREE.PlaneGeometry(1.0 * M, 0.14 * M), new THREE.PlaneGeometry(0.14 * M, 1.0 * M)]) { const o = new THREE.Mesh(geo, m); o.rotation.x = -Math.PI / 2; o.position.set(x, app.terrain.heightAt(x, z) + 0.05 * M, z); g.add(o); }
    app.scene.add(g); app.poke?.();
  }
  // (what the jobs brought while the house is being built: on its site a record of its own — an undo there never takes it back; the site's
  // «before» goes up with it: it is not the house's profit)
  _wages() {
    const c = career(), v = c.pending || 0; if (!v || !this.on || !c.site) return;
    keep({ ...c, pending: 0, site: { ...c.site, before: c.site.before + v } }); this.app.objects.add({ type: 'wage', usd: v }); this.app.budget.refresh(); this.app.saveNow?.(true);
    this.app.ui.toast(L(`С заказов пришло ${usd(v)}`, `${usd(v)} came from the jobs`)); this.app.sfx?.cash?.();
  }
  async take(kind) { const c = career(); keep({ ...c, job: { kind, lv: Math.min(3, (c.jobs?.[kind] || 0) + 1) } }); if (!(await this.goTo(JOB_SLOT, true))) keep({ ...career(), job: c.job }); }
  // (three days for the concrete: the site's clock on — everything cast on it hardens)
  _wait() { this.app.clock += 220; this.app.terrain.clock = this.app.clock; this.app.sky?.pass(220); this.app.scheduleSave?.(); this.app.poke?.(); this.app.ui.toast(L('Прошло три дня. Бетон набрал прочность', 'Three days later. The concrete is strong')); this.refresh(true); }
  _finishJob() {
    const d = this.def, st = this.stars(), P = payOf(d, this.st, this.app.budget.money), bad = Object.entries(this.st.q).filter(([, v]) => v === false);
    this.show(false); this.app.sfx?.play?.('till');
    const box = this._sheet(`<h2>${L('Решение заказчика', 'The client\'s decision')}</h2><div class="lv-stars">${st.map(star).join('')}</div>
      <div class="lv-sum"><span>${L('За работу', 'For the work')}</span><b>${usd(d.pay)}</b>${P.off ? `<span>${L('Скидка за ошибки', 'Off for the mistakes')}</span><b class="lv-minus">−${usd(P.off)}</b>` : ''}<span>${P.left >= 0 ? L('Осталось от материалов', 'Left of the materials\' money') : L('Перерасход материалов', 'Overspent on materials')}</span><b${P.left < 0 ? ' class="lv-minus"' : ''}>${P.left < 0 ? '−' : ''}${usd(Math.abs(P.left))}</b><span>${L('Вы получите', 'You get')}</span><b class="lv-left">${usd(P.total)}</b></div>
      ${bad.length ? `<div class="lv-bad"><b>${L('Что нашёл заказчик', 'What the client found')}</b>${bad.map(([k]) => `<p><b>${L(...RULES[k][0])}</b>: ${L('нет', 'no')}. ${L(...RULES[k][1])}.</p>`).join('')}</div>` : `<p>${L('Ошибок нет.', 'No mistakes.')}</p>`}
      <button class="lv-main" data-a="paid">${L(`Сдать за ${usd(P.total)}`, `Hand over for ${usd(P.total)}`)}</button><button class="lv-ghost" data-a="on">${L('Пока не сдавать, доделать', 'Not yet, keep working')}</button>`);
    box.querySelector('[data-a=on]').onclick = () => box.remove(); box.querySelector('[data-a=paid]').onclick = () => { box.remove(); this.paid(P, st); };
  }
  paid(P, st) {
    const c = career(), d = this.def; if (this.sold) return;
    keep({ ...c, ...(c.site ? { pending: (c.pending || 0) + P.total } : { cash: c.cash + P.total }), jobs: { ...c.jobs, [d.job]: (c.jobs?.[d.job] || 0) + 1 }, job: { ...(c.job || { kind: d.job, lv: d.lv }), done: { pay: P.total, stars: st.filter(Boolean).length } } });
    this.app.sfx?.cash?.(); this.refresh(true); this.app.saveNow?.(true); this._paidSheet();
  }
  _paidSheet() {
    const c = career(), q = this.sold; if (!q) return; document.querySelector('.lv-buy')?.remove();
    const b = h(`<section class="lv-buy" data-notr><b>${L('Заказ сдан', 'Job done')}</b><p>${L(`Заработано ${usd(q.pay)}.`, `Earned ${usd(q.pay)}.`)}</p>
      <div class="lv-sum">${c.site ? `<span>${L('Придёт на вашу стройку', 'Goes to your site')}</span><b class="lv-left">${usd(c.pending || 0)}</b>` : `<span>${L('На счёте', 'In the account')}</span><b class="lv-left">${usd(c.cash)}</b>`}</div>
      <button class="lv-main" data-a="home">${c.site ? L('К моей стройке', 'To my site') : L('К участку', 'To the plot')}</button><button class="lv-ghost" data-a="more">${L('Ещё заказ', 'Another job')}</button><button class="lv-ghost" data-a="look">${L('Посмотреть на работу', 'Look at the work')}</button></section>`);
    document.body.append(b); b.querySelector('[data-a=look]').onclick = () => b.remove(); b.querySelector('[data-a=home]').onclick = () => this.goTo(orderOf(c.n).id); b.querySelector('[data-a=more]').onclick = () => { b.remove(); this.choose('jobs'); };
  }
  // the jobs on the menu: the one on hand, or the three to choose from
  _jobCards() {
    const c = career(), on = c.job && !c.job.done ? jobOf(c.job) : null;
    const card = (d, go) => `<article class="lv-card job"><img src="assets/levels/job-${d.job}.jpg" alt=""><div><b>${L(...JOB_NAMES[d.job])}</b><p>${L(...d.what)}</p><p class="lv-pay">${L('За работу', 'Pay')} <b>${usd(d.pay)}</b></p><p class="lv-dim">${L(`На материалы дадут ${usd(d.advance)}`, `${usd(d.advance)} given for materials`)}</p>${go}</div></article>`;
    return `<h3 id="lv-jobs">${L('Заказы у соседей', 'Jobs for the neighbours')}</h3><p class="lv-note">${on ? L('Сначала закончите этот заказ.', 'Finish this one first.') : L('5–10 минут работы. Дом при этом ждёт.', '5–10 minutes of work. Your house waits.')}</p>
      ${on ? card(on, `<button class="lv-main" data-job="on">${this.job ? L('Продолжить', 'Continue') : L('Продолжить заказ', 'Continue the job')}</button><button class="lv-ghost" data-job="off">${L('Отказаться от заказа', 'Give the job up')}</button>`)
        : JOB_KINDS.map((k) => card(jobOf({ kind: k, lv: (c.jobs?.[k] || 0) + 1 }), `<button class="lv-main" data-take="${k}">${L('Взять заказ', 'Take the job')}</button>`)).join('')}`;
  }
  // (given up: nothing is paid; the plot given back — the player to their own)
  async dropJob() { const c = career(); if (this.job) { this.app.ready = false; await clearSlot(JOB_SLOT).catch(() => {}); keep({ ...c, job: null }); await this.goTo(orderOf(c.n).id); return; } keep({ ...c, job: null }); await clearSlot(JOB_SLOT).catch(() => {}); this.choose('jobs'); }
  async over() { if (this.job) await this.goTo(JOB_SLOT, true); else await this.siteOver(); }   // («New project» in the career: this plot from its start)

  // ---- the plot for sale: seen from above, a board at its front ------------------------------------
  _forSale() {
    const app = this.app, d = this.def, rig = app.rig;
    this.card.hidden = true;
    if (app.shovel) app.shovel.root.visible = false;
    document.getElementById('ui').classList.add('buying');
    // (the whole street to look at: out over all the lots, not the plot's own ground only)
    const l = rig.limits; this._lim = { boxX: l.boxX, boxZ: l.boxZ, wallR: l.wallR }; const wide = () => { if (this.buy) { l.boxX = 66 * M; l.boxZ = 50 * M; if (l.wallR) l.wallR = () => 84 * M; } };
    this._saleSheet(); wide(); this._signs(); this._look(true); rig.goal.dist = this._far();
    app.backdrop?.street?.showSale(false); app.backdrop?.setting?.then?.(wide); this._wide = wide;
  }
  // the camera to the lot of the class chosen: from its road side, a little aside, the lot over the sheet
  _far() { return 24 * M; }
  _look(snap = false) {
    const app = this.app, rig = app.rig, d = this.def, lot = lotFor(career(), d.k), q = lotPlace(lot), [bx, bz] = q.board; this._wide?.();
    // (the side it is seen from: the one with no street lamp and no parked car before the lot; the board to the left, over the sheet)
    const st = app.backdrop?.street, big = [...(st?.lampAt || []), ...cars()], view = (off) => { const y = (q.dir > 0 ? 0 : Math.PI) + off, r = [Math.cos(y), -Math.sin(y)], f = [-Math.sin(y), -Math.cos(y)], t = [bx + r[0] * 1.9 + f[0] * 5.5, bz + r[1] * 1.9 + f[1] * 5.5], D = 24 * Math.cos(0.36); let hit = 0;
      for (const [x, z] of big) { const X = x - t[0] + f[0] * D, Z = z - t[1] + f[1] * D, a = X * f[0] + Z * f[1], e = Math.abs(X * r[0] + Z * r[1]); if (a > 0.5 && a < D + 3 && e < a * 0.25 + 0.3) hit += 1 + 4 * (0.25 - Math.min(0.25, e / a)); } return { y, t, off, hit }; };
    const V = [-0.42, 0.42, -0.2, 0.2, 0.6, -0.6, 0.05].map(view).reduce((a, b) => (b.hit < a.hit ? b : a)), at = { target: [V.t[0] * M, 0.1 - 3.4 * M, V.t[1] * M], yaw: V.y, pitch: 0.36, dist: this._far() };
    for (const m of this.sign?.children || []) if (m.userData.lot === lot) m.rotation.y = q.board[2] + V.off * 0.75;
    if (snap) rig.setState({ ...at, dist: 46 * M, pitch: 0.5 }); else { const d0 = at.yaw - rig.yaw; at.yaw -= Math.round(d0 / (2 * Math.PI)) * 2 * Math.PI; }   // (round the shorter way)
    rig.goal.target.fromArray(at.target); rig.goal.yaw = at.yaw; rig.goal.pitch = at.pitch; rig.goal.dist = at.dist; app.poke?.();
  }
  // the boards with the prices, one a lot offered (the class chosen first)
  _signs() {
    const c = career(), d = this.def, by = new Map(); for (const k of [d.k, ...ORDERS.map((_, i) => i + 1)]) { if (k === ROW && k !== d.k && !rowOpen(c)) continue; const lot = lotFor(c, k); if (!by.has(lot)) by.set(lot, k); }
    const key = [...by].join(';'); if (this._signKey === key) return; this._boardOff(); this._signKey = key; const g = this.sign = new THREE.Group(); g.name = 'for-sale-lots';
    for (const [lot, k] of by) { const m = signMesh(orderOf(d.n, k)), q = lotPlace(lot).board; m.position.set(q[0] * M, TRAY.soil, q[1] * M); m.rotation.y = q[2] + (q[2] ? 0.35 : -0.35); m.userData.lot = lot; g.add(m); } this.app.scene.add(g);
  }
  _pick(k) { if (k === this.def.k) { this._look(); return; } keep({ ...career(), n: this.def.n, k }); this._saleSheet(); this._signs(); this._look(); this.app.sfx?.play?.('tap'); }
  // the plots to choose from: any there is the money for (436, the owner: «почему обязательно идти по цепочке?»); the one for the next step — advised;
  // of each — what a crew's projects there are, the most a metre goes for; for the one chosen — what is left and what its simplest house costs
  _saleSheet() {
    const c = career(), d = this.def, top = openTo(c), p = projectsOf(d.k)[0], left = c.cash - d.lot, crew = materials(p) + wagesOf(p), r100 = (v) => usd(Math.round(v / 100) * 100);
    const tip = plotFor(c.cash, top), o = orderOf(d.n, d.k), row = (k) => { const q = orderOf(d.n, k), on = k === d.k, shut = k === ROW && !rowOpen(c), off = (shut || q.lot > c.cash) && !on; return `<button role="radio" aria-checked="${on}" aria-label="${L(`Участок ${k}, ${usd(q.lot)}`, `Plot ${k}, ${usd(q.lot)}`)}${shut ? L(', откроется после пяти проданных домов', ', opens after five houses sold') : ''}" class="${on ? 'on' : ''}" data-k="${k}"${off ? ' disabled' : ''}><span>${k}</span><b>${shut ? L('5 домов', '5 houses') : usd(q.lot)}</b></button>`; };
    const open = ORDERS.map((_, i) => i + 1).filter((k) => k === d.k || (ORDERS[k - 1].lot <= c.cash && (k !== ROW || rowOpen(c)))), at = open.indexOf(d.k), arrow = (s) => `<button class="lv-arr" data-go="${s}" aria-label="${s < 0 ? L('Предыдущий участок', 'Previous plot') : L('Следующий участок', 'Next plot')}"${open.length < 2 ? ' disabled' : ''}>${s < 0 ? '‹' : '›'}</button>`;
    this.buy?.remove(); this.buy = h(`<section class="lv-buy lv-pick" data-notr><div class="lv-nav">${arrow(-1)}<div><b>${L(`Участок ${d.k}`, `Plot ${d.k}`)}${d.k === tip ? `, ${L('наш совет', 'our advice')}` : ''}</b><i>${L(...o.what)} ${L(`или свой, до ${usd(CEIL[d.k - 1])} за м²`, `or your own, up to ${usd(CEIL[d.k - 1])} a m²`)}</i></div>${arrow(1)}</div>
      <div class="lv-plots" role="radiogroup" aria-label="${L('Участок', 'The plot')}">${ORDERS.map((_, i) => row(i + 1)).join('')}</div>
      <div class="lv-sum"><span>${L('У вас', 'You have')}</span><b>${usd(c.cash)}</b><span>${L('Останется на дом', 'Left for the house')}</span><b class="lv-left">${usd(left)}</b><span>${L('Простой дом с бригадой', 'A simple house with a crew')}</span><b>≈ ${r100(crew)}</b><span>${L('Своими руками', 'With your own hands')}</span><b>≈ ${r100(materials(p))}</b></div>
      <button class="lv-main">${L(`Купить участок за ${usd(d.lot)}`, `Buy the plot for ${usd(d.lot)}`)}</button><button class="lv-ghost">${L('Заказы и меню', 'Jobs and menu')}</button>
      <p class="lv-hint">${L('Один палец поворачивает вид, два двигают и приближают', 'One finger turns the view, two move and zoom it')}</p></section>`);
    document.body.append(this.buy);
    this.buy.querySelector('.lv-main').onclick = () => this._buy(); this.buy.querySelector('.lv-ghost').onclick = () => this.choose();
    for (const b of this.buy.querySelectorAll('[data-k]')) b.onclick = () => this._pick(+b.dataset.k);
    for (const b of this.buy.querySelectorAll('[data-go]')) b.onclick = () => this._pick(open[(at + +b.dataset.go + open.length) % open.length]);
  }
  _board(sold) { this._boardOff(); this.sign = signMesh(sold && this.built ? { ...this.def, size: [this.built.a, this.built.b] } : sold && this.own ? { ...this.def, size: this.own.size.map((v) => +v.toFixed(1)) } : this.def, sold); this.sign.position.set(4.6 * M, TRAY.soil, -(TRAY.innerZ / 2) + 1.4 * M); this.app.scene.add(this.sign); }
  _boardOff() { if (this.sign) this._gone(this.sign); this.sign = null; this._signKey = null; }
  _gone(g) {
    const app = this.app; app.scene.remove(g); app.poke?.();
    // (its materials let go only when the shaders' background warm-up is over: disposed under it, three's poll threw — as backdrop.js)
    const gone = () => g.traverse((o) => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); }); if (app.warming) app.warming.then(gone); else gone();
  }
  _buy() {
    const app = this.app, d = this.def, c = career(); if (this.rec) return;
    if (c.cash < d.lot) { app.ui.toast(L('Не хватает денег на участок', 'Not enough money for the plot')); return; }
    const left = c.cash - d.lot; keep({ ...c, n: d.n, k: d.k, cash: 0, site: { before: c.cash, lot: lotFor(c, d.k) } });
    if (d.n > 1) clearSlot(orderOf(d.n - 1).id).catch(() => {});   // (the house sold before it: its place on the phone given back)
    app.objects.add({ type: 'level', id: undefined, level: d.id, t: app.clock }); app.objects.add({ type: 'budget', money: left, start: left });
    this.buy?.remove(); this.buy = null; document.getElementById('ui').classList.remove('buying');
    this._boardOff();
    app.sfx?.cash?.(); app.budget.refresh();
    // (the lot bought is worked on in the middle of the street, where the site is: the picture goes dark for a moment and opens on it)
    Object.assign(app.rig.limits, this._lim || {}); this._wide = this._lim = null; app.backdrop?.street?.showSale(true);
    { const f = h('<div class="lv-cut"></div>'); document.body.append(f); f.addEventListener('animationend', () => f.remove()); setTimeout(() => f.remove(), 1500); }
    app.rig.setState({ target: [0, 0.1, 0], yaw: 0.45, pitch: 0.62, dist: 32 * M });
    app.rig.goal.target.set(0, 0.1, 0); app.rig.goal.dist = 24 * M; app.rig.goal.pitch = 0.55; app.rig.goal.yaw = 0.45; app.poke?.();
    app.scheduleSave?.(); app.saveNow?.(true); this.refresh(true); this.show(true);
  }

  // ---- the task: read off the plot when something changed ------------------------------------------
  changed() { if (!this.on) return; clearTimeout(this._t); this._t = setTimeout(() => this.refresh(), 700); }
  refresh(now = false) {
    if (!this.card) return; const on = this.on; this.card.hidden = !on; if (!on) { this.panel.hidden = true; return; }
    // (not while the hand works: it looks over the whole plot)
    if (!now && (this.app.journal.pending || this.app.busy?.())) { this.changed(); return; }
    try { this.st = this.job ? (this._marks(), checkJob(this.app, this.def)) : check(this.app, this.need); } catch (e) { console.warn('level check', e); return; }
    const was = this._ok, ok = this.stages.map(([k]) => this.st[k].ok); this._ok = ok;
    if (was) { const i = ok.findIndex((v, n) => v && !was[n]); if (i >= 0) { this.app.ui.toast(L(`Готово: ${this.stages[i][1][0]}`, `Done: ${this.stages[i][1][1]}`)); this.app.sfx?.play?.('till'); } }
    this._draw();
  }
  // the project the house was built by (all its windows in), or null
  get built() { const p = projectOf(this.app); return p && !this.app.crews.missingWins(p).length ? p : null; }
  get need() { if (this.job) return this.def.need; const p = projectOf(this.app); return p ? { ...needOf(p), own: 'more' } : { ...this.def.need, area: [4, 2000], high: 2, windows: 1, own: 'only' }; }
  // (what is built with no project: the biggest of it)
  get own() { return !this.job && !projectOf(this.app) ? this.st?.own?.items[0] || null : null; }
  // the third star's plan of the costs: the project's materials + 12 %
  // (the facade begun: its materials too; what is on the plot: its materials)
  get plan() { const p = this.job ? null : projectOf(this.app), f = this.job ? null : this.st?.facade, m = (f?.k > 0.01 ? (p ? facadeOf(p).mat : f.area * FAC_M2) : 0) + (this.job ? 0 : this.st?.yard?.mat || 0); return p ? Math.round((materials(p) + m) * 1.12 / 100) * 100 : this.own?.ok ? Math.round((this.st.own.mat + m) * 1.12 / 100) * 100 : this.def.plan + Math.round(m * 1.12 / 100) * 100; }
  get next() { const i = this.stages.findIndex(([k]) => !this.st?.[k].ok); return i < 0 ? this.stages.length : i; }
  stars() { const s = this.st, all = this.stages.every(([k]) => s[k].ok); return [all, all && !Object.values(s.q).includes(false), all && this.spent <= this.plan]; }
  get spent() { const b = this.app.budget.rec; return b ? b.start - b.money : 0; }
  show(on) { this.open = on; this._draw(); }
  _draw() {
    const n = this.next, all = n === this.stages.length, s = this.st; if (!s) return;
    if (this.sold) { this.card.innerHTML = `<b>${this.job ? L('Заказ сдан', 'Job done') : L('Дом продан', 'House sold')}</b><small>${L('Дальше', 'Next')}</small>`; this.card.classList.add('ready'); this.panel.hidden = true; if (this.open) { this.open = false; if (this.job) this._paidSheet(); else this._soldSheet(); } return; }
    // (not a word of the mistakes here: the buyer finds them — the owner, 2026-12-23: «показать ошибки в момент продажи, так будет интрига, особенно при найме бригад»)
    this.card.innerHTML = all ? (this.job ? `<b>${L('Работа готова', 'The work is ready')}</b><small>${L('Сдать', 'Hand it over')}</small>` : `<b>${L('Дом готов', 'The house is ready')}</b><small>${L('Продать', 'Sell it')}</small>`) : `<b>${n + 1}. ${L(...this.stages[n][1])}</b><small>${n + 1} ${L('из', 'of')} ${this.stages.length}</small><i style="width:${Math.round(100 * s[this.stages[n][0]].k)}%"></i>`;
    this.card.classList.toggle('ready', all); this.card.setAttribute('aria-expanded', this.open);
    this.panel.hidden = !this.open; if (!this.open) return;
    const row = ([k, name, what, group], i) => {
      const q = s[k], cur = i === n;
      return `<li class="${q.ok ? 'done' : cur ? 'cur' : ''}"><div class="lv-st"><span class="lv-tick">${q.ok ? '✓' : i + 1}</span><b>${L(...name)}</b>${!q.ok && q.k > 0.02 ? `<em>${Math.round(q.k * 100)} %</em>` : ''}</div>${cur ? `<p>${!this.job && !projectOf(this.app) && FREE[k] ? L(...FREE[k]) : `${L(...what)}${k === 'open' ? ` ${L(`Окон — не меньше ${this.need.windows}.`, `At least ${this.need.windows} windows.`)}` : ''}`}</p>` : ''}
        ${cur && k === 'mark' && !this.job ? `<button class="lv-go" data-proj>${projectOf(this.app) || plansOf(this.app).length ? L('Сменить проект', 'Change the project') : L('Выбрать проект дома', 'Choose a house project')}</button>` : ''}
        ${cur && !s.wait ? this._crewBtn(k) : ''}
        ${cur ? (s.wait ? `<button class="lv-go" data-wait>${L('Подождать три дня', 'Wait three days')}</button>` : `<button class="lv-go" data-go="${group}">${L('Открыть инструмент', 'Open the tool')}</button>`) : ''}</li>`; };
    this.panel.innerHTML = `<div class="lv-head"><b>${(() => { const p = this.job ? null : projectOf(this.app); return p ? `${L(...p.name)}, ${LANG === 'en' ? p.a : String(p.a).replace('.', ',')} × ${LANG === 'en' ? p.b : String(p.b).replace('.', ',')} ${L('м', 'm')}` : plansOf(this.app).length ? planName(plansOf(this.app).at(-1)) : this.own ? L('Своя постройка', 'Your own building') : L(...this.def.what); })()}</b><button class="icon" aria-label="${L('Закрыть', 'Close')}">✕</button></div>
      <ol>${this.stages.map(row).join('')}${this._ownRow()}${this._secRow()}${all && !this.job ? this._facRow() : ''}${this._yardRow(all)}</ol>
      <div class="lv-foot">${this.stars().map((on, i) => `<span>${i === 1 ? '<i class="lv-ask">?</i>' : star(on)}${[this.job ? L('сделано', 'done') : L('дом сдан', 'house built'), L('без ошибок', 'no mistakes'), L(`до ${usd(this.plan)}`, `under ${usd(this.plan)}`)][i]}</span>`).join('')}</div>
      ${all ? `<button class="lv-main">${this.job ? L('Позвать заказчика', 'Call the client') : L('Показать покупателю', 'Show it to a buyer')}</button>` : this.canRaw ? `<button class="lv-ghost" data-raw>${L('Продать недостроенным', 'Sell it unfinished')}</button>` : ''}`;
    this.panel.querySelector('.icon').onclick = () => this.show(false);
    this.panel.querySelector('[data-proj]')?.addEventListener('click', () => { this.show(false); this.projects(); });
    for (const b of this.panel.querySelectorAll('[data-crew]')) b.addEventListener('click', (e) => { const k = e.currentTarget.dataset.crew; this.show(false); this.hireSheet(k); });
    this.panel.querySelector('[data-wait]')?.addEventListener('click', () => this._wait());
    this.panel.querySelector('.lv-go[data-go]')?.addEventListener('click', (e) => { const g = e.currentTarget.dataset.go; this.show(false); if (this.job) this._ready(); this.app.ui.openGroup(g); });
    this.panel.querySelector('.lv-main')?.addEventListener('click', () => this.inspect());
    this.panel.querySelector('[data-more]')?.addEventListener('click', () => { this.show(false); this.ownSheet({ kind: 'garage', a: 4, b: 6 }); });
    for (const b of this.panel.querySelectorAll('[data-sell]')) b.onclick = () => this.secSheet(+b.dataset.sell);
    this.panel.querySelector('[data-raw]')?.addEventListener('click', () => this.inspect(true));
  }
  // ---- a row sold section by section (446, the owner): a section with its windows and its door in, under the common roof, finds its buyer while the others are being
  // finished — its share of what the whole brings that day (a facade or a garden made later adds nothing to it); the money goes to the site. The last goes with the plot.
  // What is sold is told by the site's own records: a wage with its section, apart from the journal, as the jobs' money is
  get parts() { return this.app.objects.all('wage').filter((w) => w.part != null); }
  _rest(v) { const p = projectOf(this.app), n = p?.secs ? this.parts.length : 0; return n ? r10(v * (p.secs.length - n) / p.secs.length) : v; }
  // (0: ready to be sold; n: so many windows and doors to go; null — no such sale yet)
  secLeft(i) { const p = projectOf(this.app); return p?.secs && this.st?.walls.ok && this.st.roof.ok ? this.app.crews.missingWins(p).filter((w) => w.key && secOf(p, w.x) === i).length : null; }
  _secRow() {
    const p = this.job ? null : projectOf(this.app); if (!p?.secs || this.secLeft(0) == null) return ''; const sold = new Map(this.parts.map((w) => [w.part, w.usd])), one = r10(priceOf(this.def, { ...this.st, q: {}, yq: {} }, p).total / p.secs.length), last = sold.size >= p.secs.length - 1;
    return `<li class="${last ? 'done' : 'cur'}" data-secs><div class="lv-st"><span class="lv-tick">${last ? '✓' : '+'}</span><b>${L('Продажа по секциям', 'Sale by sections')}</b></div>
      ${p.secs.map((_, i) => { const n = this.secLeft(i), name = `${L('Секция', 'Section')} ${i + 1}`; return `<p data-sec="${i}"><b>${name}</b>: ${sold.has(i) ? `${L('продана за', 'sold for')} ${usd(sold.get(i))}` : n ? L(`не хватает окон и дверей: ${n}`, `windows and doors to go: ${n}`) : last ? L('последняя, продаётся вместе с участком', 'the last one, sold with the plot') : L('готова', 'ready')}</p>${!sold.has(i) && !n && !last ? `<button class="lv-go" data-sell="${i}">${L(`Продать секцию ${i + 1}, до ${usd(one)}`, `Sell section ${i + 1}, up to ${usd(one)}`)}</button>` : ''}`; }).join('')}
      ${last ? '' : `<p>${L('Деньги сразу придут на стройку. Фасад и участок, сделанные потом, цену проданной секции не поднимут.', 'The money comes to the site at once. A facade or a garden made later adds nothing to a section already sold.')}</p>`}</li>`;
  }
  secSheet(i) {
    this.refresh(true); const app = this.app, p = projectOf(app), d = this.def; if (!p?.secs || this.sold || this.secLeft(i) !== 0 || this.parts.some((w) => w.part === i) || this.parts.length >= p.secs.length - 1) return;
    const P = priceOf(d, this.st, p), n = p.secs.length, v = r10(P.total / n), bad = [...Object.entries(this.st.q), ...Object.entries(this.st.yard?.q || {})].filter(([, q]) => q === false), g = app.rig.goal, [a, b] = p.secs[i]; this.show(false);
    g.target.set((p.cx + (a + b) / 2) * M, 0.1, p.cz * M); g.yaw = Math.PI - 0.35; g.pitch = 0.3; g.dist = 22 * M; app.poke?.();
    const box = h(`<section class="lv-buy" data-notr><b>${L(`Секция ${i + 1}: покупатель нашёлся`, `Section ${i + 1}: there is a buyer`)}</b>${bad.length ? `<div class="lv-bad"><b>${L('Что нашёл покупатель', 'What the buyer found')}</b>${bad.map(([k]) => `<p>${L(...RULES[k][0])}: ${L('нет', 'missing')}</p>`).join('')}</div>` : `<p>${L('Ошибок стройки нет.', 'No building mistakes.')}</p>`}
      <div class="lv-sum"><span>${L('Фасад', 'Facade')}</span><b>${P.fac ? L('есть', 'done') : L('нет', 'none')}</b>${P.off ? `<span>${L('Скидка за ошибки', 'Off for the mistakes')}</span><b class="lv-minus">−${usd(P.off / n)}</b>` : ''}<span>${L('Готов заплатить', 'Will pay')}</span><b class="lv-left">${usd(v)}</b></div>
      <button class="lv-main">${L(`Продать секцию за ${usd(v)}`, `Sell the section for ${usd(v)}`)}</button><button class="lv-ghost">${L('Пока не продавать', 'Not yet')}</button></section>`);
    document.querySelector('.lv-buy')?.remove(); document.body.append(box); box.querySelector('.lv-ghost').onclick = () => { box.remove(); this.show(true); };
    box.querySelector('.lv-main').onclick = () => { box.remove(); if (this.parts.some((w) => w.part === i)) return; if (app.journal.pending) app.journal.commit(app.clock); app.objects.add({ type: 'wage', usd: v, part: i }); app.budget.refresh(); app.sfx?.cash?.(); app.ui.toast(L(`Секция ${i + 1} продана: ${usd(v)} пришли на стройку`, `Section ${i + 1} sold: ${usd(v)} came to the site`)); app.saveNow?.(true); this.refresh(true); this.show(true); };
  }
  // (the house is up: sold as it is, or with a facade first — what each brings)
  _facRow() {
    const f = this.st.facade || { ok: false, k: 0 }, d = this.def, p = this.built, st = { ...this.st, q: {} }, box = this._rest(priceOf(d, st, p, false).total), full = this._rest(priceOf(d, st, p, true).total);   // (the prices of a house with no mistakes: what is wrong with this one the buyer will say)
    return `<li class="${f.ok ? 'done' : 'cur'}" data-fac><div class="lv-st"><span class="lv-tick">${f.ok ? '✓' : '+'}</span><b>${L('Фасад, по желанию', 'A facade, if you like')}</b>${!f.ok && f.k > 0.02 ? `<em>${Math.round(f.k * 100)} %</em>` : ''}</div>
      ${f.ok ? '' : `<p>${L(`Коробку купят за ${usd(box)}, дом с фасадом за ${usd(full)}, если покупатель не найдёт ошибок. Нужны утеплитель, сетка и штукатурка или панели на всех наружных стенах.`, `The bare house sells for ${usd(box)}, with a facade for ${usd(full)}, if the buyer finds no mistakes. It takes insulation, mesh and plaster, or panels, on every outside wall.`)}</p>`}
      ${f.ok ? '' : `${this._crewBtn('facade')}<button class="lv-go" data-go="facadeG">${L('Открыть инструмент', 'Open the tool')}</button>`}</li>`;
  }

  // (built with no project: what stands on the plot and what it would bring — not a word of the mistakes: the buyer's to find; what each lacks to be finished)
  _ownRow() {
    if (!this.own) return this.built && !this.job ? this._moreRow() : ''; const P = ownPrice(this.def, { ...this.st, q: {} });
    return `<li class="${P.area ? 'done' : ''}" data-own><div class="lv-st"><span class="lv-tick">${P.area ? '✓' : '+'}</span><b>${L('Что на участке', 'On the plot')}</b></div>${P.list.map((q) => `<p><b>${ownName(q.b)}: ${usd(q.usd)}</b>${q.b.ok ? '' : `<br>${L('Не достроено', 'Not finished')}: ${q.b.lack.map((k) => L(...LACK[k])).join(', ')}`}${q.over ? `<br>${L('Дороже за метр здесь не купят. На дорогом участке заплатят больше.', 'No one pays more a metre here. A dearer plot brings more.')}` : ''}${q.b.noStair ? `<br>${L('Этаж без лестницы в цену не входит.', 'A floor with no stair to it is not counted.')}` : ''}</p>`).join('')}${this._more()}</li>`;
  }
  // (437: the main house done — the crews go on with the next building: what is begun first, else a new one)
  _moreRow() { const m = this._more(); return m ? `<li data-own><div class="lv-st"><span class="lv-tick">+</span><b>${L('Ещё постройка', 'Another building')}</b></div>${m}</li>` : ''; }
  _more() {
    if (this.job || this.stages.some(([k]) => !this.st[k].ok)) return ''; const C = this.app.crews; if (!C) return ''; if (C.rec) return ['concrete', 'mason', 'roof', 'window'].includes(C.rec.kind) ? `<p class="lv-note2">${L('Бригада работает', 'A crew is at work')}</p>` : '';
    for (const k of ['concrete', 'mason', 'roof', 'window']) { const q = C.quote(k); if (q?.left > 0.001 && !q.why) return `<button class="lv-go hire" data-crew="${k}">${L('Нанять бригаду', 'Hire a crew')}: ${L(...CREWS[k].name).toLowerCase()}, ${L('от', 'from')} ${usd(q.usd[0])}</button>`; }
    return `<button class="lv-go" data-more>${L('Построить ещё одно здание', 'Put up another building')}</button>`;
  }

  // (the plot: what a buyer adds for the fence, the pool, … — kept in sight while they are being built)
  _yardRow(all) {
    if (this.job || (!all && !this.st.roof.ok && !this.st.yard?.items.length)) return ''; const Y = priceOf(this.def, { ...this.st, yq: {} }, projectOf(this.app)).Y, on = Y.usd > 0, C = this.app.crews;
    const hire = !C ? '' : C.rec ? (['fence', 'pool', 'garden'].includes(C.rec.kind) ? `<p class="lv-note2">${L('Бригада работает', 'A crew is at work')}</p>` : '') : ['fence', 'garden', 'pool'].map((k) => { const q = C.quote(k); return !q || !(q.left > 0.02) ? '' : `<button class="lv-go hire" data-crew="${k}">${L('Нанять', 'Hire')}: ${L(...CREWS[k].name).toLowerCase()}${q.why ? '' : `, ${L('от', 'from')} ${usd(q.usd[0])}`}</button>`; }).join('');
    return `<li class="${on ? 'done' : all ? 'cur' : ''}" data-yard><div class="lv-st"><span class="lv-tick">${on ? '✓' : '+'}</span><b>${L('Участок, по желанию', 'The plot, if you like')}</b></div><p>${on ? `${L(`Покупатель доплатит до ${usd(Y.usd)}`, `The buyer will add up to ${usd(Y.usd)}`)}: ${Y.items.map((q) => `${L(...YARD_NAMES[q.k]).toLowerCase()} ${usd(q.usd)}`).join(', ')}.` : L('За забор, бассейн, дорожки, газон, деревья и светильники покупатель доплатит: материалы и работа хорошей бригады, плюс 50 %.', 'For a fence, a pool, paths, a lawn, trees and lamps the buyer adds the materials and a good crew\'s work, plus 50%.')} ${Y.full > Y.limit ? L(`Это больше ${usd(Y.limit)}, половины цены дома: сверх неё наценка 15 %, а не 50 %.`, `That is over ${usd(Y.limit)}, half the price of the house: beyond it the markup is 15%, not 50%.`) : Y.limit < 100 ? '' : L(`Наценка действует до ${usd(Y.limit)}, половины цены дома.`, `The markup holds up to ${usd(Y.limit)}, half the price of the house.`)}</p>${on ? '' : `<p>${L('Норма: столбы забора 60 × 60, у ворот 80 × 80; в чаше бассейна два слоя гидроизоляции; под плиткой геотекстиль.', 'The norm: fence posts of 60 × 60, 80 × 80 at the gate; two coats of waterproofing in the pool; geotextile under the pavers.')}</p>`}${hire}</li>`;
  }

  // ---- the project, the crews, a machine for hire -----------------------------------------------------------
  // which crew does a stage (the ring beam under a roof is the masons')
  crewOf(k) {
    const j = this.def.job, app = this.app; if (j === 'fence') return 'fence'; if (j === 'blind') return 'concrete';
    if (j === 'garage') return k === 'gate' ? 'window' : k === 'frame' && !app.objects.all('belt').some((b) => b.stripped) ? 'mason' : 'roof';
    return { earth: 'concrete', found: 'concrete', walls: 'mason', roof: (app.crews.quote('mason')?.left || 0) > 0.001 && !app.crews.quote('mason').why ? 'mason' : 'roof', open: 'window', facade: 'facade' }[k] || null;
  }
  _crewBtn(k) {
    const c = this.crewOf(k), app = this.app; if (!c || !app.crews) return ''; if (app.crews.rec) return `<p class="lv-note2">${L('Бригада работает', 'A crew is at work')}</p>`;
    const q = app.crews.quote(c); if (!q || !(q.left > 0.001) || (q.why === 'project' && c !== 'mason' && this.own)) return '';
    return `<button class="lv-go hire" data-crew="${c}">${L('Нанять бригаду', 'Hire a crew')}: ${L(...CREWS[c].name).toLowerCase()}${q.why ? '' : `, ${L('от', 'from')} ${usd(q.usd[0] || q.usd[1])}`}</button>`;
  }
  projects() {
    const app = this.app, d = this.def, en = LANG === 'en', cur = projectOf(app), num = (v) => (en ? String(v) : String(v).replace('.', ','));
    const box = this._sheet(`<div class="lv-head"><h2>${L('Проект дома', 'House project')}</h2><button class="icon" aria-label="${L('Закрыть', 'Close')}">✕</button></div><p class="lv-note">${L('По проекту строит бригада, по готовому или по вашему. Без проекта вы строите сами что хотите.', 'A crew builds by a project, a ready one or your own. Without one you build whatever you like yourself.')}</p>
      ${`<article class="lv-card proj own"><div>${OWN_SVG}</div><div><b>${L('Свой дом', 'A house of your own')}</b><p>${L('Любая форма и любой размер: дом, гараж, баня, несколько построек, дома в ряд. Готово, когда есть стены, крыша, дверь и окна в проёмах.', 'Any shape and size: a house, a garage, a bath-house, several buildings, a row of houses. Finished once it has walls, a roof, a door and windows in its openings.')}</p><p>${L('Покупатель заплатит за материалы и работу с наценкой: от 50 % за один этаж до 100 % за большой дом. Задайте размеры, и дом построят бригады. Или стройте руками.', 'The buyer pays for the materials and the work with a markup: from 50% for one storey to 100% for a big house. Set the size and the crews build it. Or build by hand.')}</p><button class="lv-main" data-plan>${plansOf(app).length ? L('Изменить свой проект', 'Change your project') : L('Задать размеры', 'Set the size')}</button><button class="lv-ghost" data-own>${cur ? L('Строить без проекта', 'Build without a project') : L('Строить самому', 'Build it yourself')}</button></div></article>`}
      ${projectsOf(d.k).map((p) => { const m = materials(p), w = Math.round(wagesOf(p) / 50) * 50, r50 = (v) => usd(Math.round(v / 50) * 50), won = (f) => `≈ ${usd(Math.round((saleOf(d, p, f) - costOf(d, p, f)) / 100) * 100)}`; return `<article class="lv-card proj"><div>${sketch(p, en)}</div><div><b>${L(...p.name)}${p.villa ? ` · ${L('вилла', 'a villa')}` : ''}</b><p>${num(p.a)} × ${num(p.b)} ${L('м', 'm')}, ${num(+areaOf(p).toFixed(0))} ${L('м²', 'm²')}. ${[L('Один этаж', 'One storey'), L('Два этажа', 'Two storeys'), L('Три этажа', 'Three storeys')][(p.storeys || 1) - 1]}, ${L(...ROOFS[p.roof.style])}${p.rooms[0] ? `. ${L(...p.rooms).replace(/^./, (c) => c.toUpperCase())}` : ''}.</p>
        <div class="lv-sum"><span>${L('Материалы', 'Materials')}</span><b>≈ ${usd(m)}</b><span>${L('Бригады', 'Crews')}</span><b>≈ ${usd(w)}</b><span>${L('Продажа коробкой', 'Sale as a bare house')}</span><b>${usd(saleOf(d, p))}</b><span>${L('Заработок', 'Profit')}</span><b class="lv-left">${won(false)}</b></div>
        <div class="lv-sum lv-fac"><span>${L('Фасад с бригадой', 'Facade with a crew')}</span><b>≈ ${r50(facadeOf(p).mat + facadeWage(p) + hangOf(p))}</b><span>${L('Продажа с фасадом', 'Sale with a facade')}</span><b>${usd(saleOf(d, p, true))}</b><span>${L('Заработок', 'Profit')}</span><b class="lv-left">${won(true)}</b></div><button class="lv-main" data-p="${p.key}">${cur?.key === p.key ? L('Выбран', 'Chosen') : L('Строить этот', 'Build this one')}</button></div></article>`; }).join('')}`);
    box.querySelector('[data-plan]').onclick = () => { box.remove(); this.ownSheet(); }; box.querySelector('[data-own]').onclick = () => { if (this.setOwn()) box.remove(); };
    box.querySelector('.icon').onclick = () => box.remove(); for (const b of box.querySelectorAll('[data-p]')) b.onclick = () => { if (this.setProject(b.dataset.p)) box.remove(); };
  }
  // (the project put away: what is built stays, and is taken for what it is)
  setOwn() {
    const app = this.app; if (app.crews?.rec) { app.ui.toast(L('Сначала бригада закончит работу', 'First the crew finishes its work')); return false; }
    const idle = this.planOpen; if (projectOf(app) || idle) { if (app.journal.pending) app.journal.commit(app.clock); app.journal.act('project', { key: null }, app.clock, () => { for (const r of app.objects.all('project')) if (r.key !== 'own' || r.id === idle?.id) app.objects.remove(r.id); }); }
    this.refresh(true); this.show(true); return true;
  }

  // ---- a project of the player's own (437): what to build, its size, its storeys, its roof, its windows — drawn and priced as it is chosen ----
  // (the one begun last is changed while nothing of it is in the ground; a slab or an outline marked already — its size is taken)
  get planOpen() { const p = plansOf(this.app).at(-1); return p && !(this.app.crews.soil(p).dug > 0.02) && !this.app.crews.soil(p).conc ? p : null; }
  ownSheet(q0 = null) {
    const app = this.app, d = this.def, en = LANG === 'en', num = (v) => (en ? String(v) : String(v).replace('.', ',')), r50 = (v) => usd(Math.round(v / 50) * 50);
    if (app.crews.rec) { app.ui.toast(L('Сначала бригада закончит работу', 'First the crew finishes its work')); return; }
    const bare = [...bareRects(app), ...bareStrips(app)].sort((a, b) => a.id - b.id).at(-1), begun = bare && this._begun(bare), sz = bare && sizeOut(bare), size = bare ? { a: sz.a - 0.1, b: sz.b - 0.1, base: bare.kind === 'trench' ? 'strip' : 'slab' } : {}, small = bare && size.a <= 7.6 && size.b >= 5.4 && size.b <= 7.1 && size.a <= size.b;
    let q = tidy({ ...DEF, ...(small ? { kind: 'garage' } : {}), ...(q0 || this.planOpen?.own || {}), ...size }); const box = this._sheet('<div data-body></div>'), body = box.querySelector('[data-body]');
    const seg = (k, list) => `<div class="lv-opts" role="radiogroup">${list.map(([v, n]) => `<button role="radio" aria-checked="${(q[k] ?? 'slab') === v}" class="${(q[k] ?? 'slab') === v ? 'on' : ''}"${k === 'base' && begun && (q.base || 'slab') !== v ? ' disabled' : ''} data-k="${k}" data-v="${v}">${n}</button>`).join('')}</div>`;
    const step = (k, name) => { const [lo, hi] = limitsOf(q)[k]; return `<div class="lv-num"><span>${name}</span><button data-s="${k}" data-d="-0.5" aria-label="${name} −"${q[k] <= lo ? ' disabled' : ''}>−</button><b>${num(q[k])} ${L('м', 'm')}</b><button data-s="${k}" data-d="0.5" aria-label="${name} +"${q[k] >= hi ? ' disabled' : ''}>+</button></div>`; };
    const draw = () => {
      const p = ownPlan(q), m = materials(p), w = wagesOf(p), house = q.kind === 'house', S0 = (f) => ownPrice(d, { own: { items: [{ ok: true, cost: m + w, matSum: m, area: areaOf(p), storeys: p.storeys, villa: p.villa }] }, facade: { area: facadeOf(p).area }, q: {} }, f), P = S0(false), cap = P.list[0].over;
      body.innerHTML = `<div class="lv-head"><h2>${L('Свой проект', 'Your own project')}</h2><button class="icon" aria-label="${L('Закрыть', 'Close')}">✕</button></div>${seg('kind', [['house', L('Дом', 'House')], ['garage', L('Гараж', 'Garage')]])}
        <div class="lv-draw">${sketch(p, en)}</div>${step('a', L('Вдоль улицы', 'Along the street'))}${step('b', L('В глубину', 'Depth'))}
        ${house ? `<h3>${L('Этажи', 'Storeys')}</h3>${seg('n', [[1, '1'], [2, '2'], [3, '3']])}` : ''}<h3>${L('Крыша', 'Roof')}</h3>${seg('roof', [['gable', L('Двускатная', 'Gable')], ['hip', L('Вальмовая', 'Hip')], ['mono', L('Односкатная', 'Single pitch')], ['flat', L('Плоская', 'Flat')]])}
        <h3>${L('Фундамент', 'Foundation')}</h3>${seg('base', [['slab', L('Плита', 'Slab')], ['strip', L('Лента и тёплый пол', 'Strips and a warm floor')]])}
        ${house ? `<h3>${L('Окна во двор', 'Windows to the yard')}</h3>${seg('glass', [[false, L('Обычные', 'Ordinary')], [true, L('В пол', 'Floor to ceiling')]])}` : ''}
        <div class="lv-sum"><span>${L('Площадь', 'Area')}</span><b>${num(+areaOf(p).toFixed(0))} ${L('м²', 'm²')}</b><span>${L('Материалы', 'Materials')}</span><b>≈ ${r50(m)}</b><span>${L('Бригады', 'Crews')}</span><b>≈ ${r50(w)}</b><span>${L('Купят коробку за', 'Bare, it sells for')}</span><b>≈ ${r50(P.house)}</b></div>${cap ? `<p class="lv-note">${L('Дороже за метр здесь не купят. На дорогом участке заплатят больше.', 'No one pays more a metre here. A dearer plot brings more.')}</p>` : ''}
        <button class="lv-main" data-go>${L('Строить', 'Build it')}</button>`;
      body.querySelector('.icon').onclick = () => box.remove(); for (const b of body.querySelectorAll('[data-k]')) b.onclick = () => { const k = b.dataset.k, v = b.dataset.v; q = tidy({ ...q, [k]: k === 'n' ? +v : k === 'glass' ? v === 'true' : v }); draw(); };
      for (const b of body.querySelectorAll('[data-s]')) b.onclick = () => { q = tidy({ ...q, [b.dataset.s]: q[b.dataset.s] + +b.dataset.d }); draw(); }; body.querySelector('[data-go]').onclick = () => { if (this.setPlan(q)) box.remove(); };
    }; draw();
  }
  // (is anything dug or cast in an outline: then what it is does not change)
  _begun(o) { const t = this.app.terrain, P = o.kind === 'rect' ? [[(o.x0 + o.x1) / 2, (o.z0 + o.z1) / 2]] : o.pts.slice(1).map(([x, z], i) => [(x + o.pts[i][0]) / 2, (z + o.pts[i][1]) / 2]); return P.some(([x, z]) => { const i = t.index(x, z); return t.conc[i] > 0 || t.orig[i] - t.nat[i] > 0.05 / MODEL_SCALE; }); }
  setPlan(q) {
    const app = this.app, O = app.objects, p = ownPlan(q), old = this.planOpen, had = old && app.crews.outline(old), mine = had && had.plan ? had.id : null;
    // (the old project's place — if it was put there by itself, it goes with it; the player's own outline stays)
    const at = (() => { const all = O.all('project').filter((r) => r.id !== old?.id), app2 = { ...app, objects: { all: (t) => (t === 'project' ? all : t === 'outline' ? O.all(t).filter((o) => o.id !== mine) : O.all(t)), get: (i) => O.get(i) }, terrain: app.terrain }; return siteForOwn(app2, p); })();
    if (at.why) { app.ui.toast(L('Для такого здания на участке нет места. Уменьшите размеры', 'No room for such a building on the plot. Make it smaller')); return false; }
    // (strips or a slab, 441: his own outline marked and not begun is made what is asked; begun — it stays, and a bearing wall inside needs its strip)
    const strip = p.base === 'strip', own = at.outline, begun = own && this._begun(own), same = own && (own.kind === 'trench') === strip && (!strip || bears(own, p, at.x, at.z));
    if (begun && !same) { app.ui.toast(strip && own.kind === 'trench' ? L('Под несущую стену внутри нужна своя лента. Добавьте её или выберите дом без такой стены', 'The bearing wall inside needs a strip under it. Add one or choose a house without such a wall') : L('Фундамент уже начат. Поменять его нельзя', 'The foundation is begun. It can not be changed')); return false; }
    const M1 = 1 / MODEL_SCALE, a = (p.a + 0.1) / 2 * M1, b = (p.b + 0.1) / 2 * M1; if (app.journal.pending) app.journal.commit(app.clock);
    app.journal.act('project', { key: 'own' }, app.clock, () => { if (old) O.remove(old.id); if (mine) O.remove(mine); if (own && !same) O.remove(own.id); if (!same) O.add(strip ? { ...stripOutline(p, at.x, at.z), plan: true } : { type: 'outline', kind: 'rect', plan: true, x0: at.x - a, z0: at.z - b, x1: at.x + a, z1: at.z + b, depth: +(350 / MODEL_SCALE).toFixed(1) }); O.add({ type: 'project', key: 'own', own: p.own, x: at.x, z: at.z }); });
    app.sfx?.play?.('stake'); app.rig.goal.target.set(at.x, 0.1, at.z); app.rig.goal.dist = 22 * M1; app.poke?.(); this.refresh(true); this.show(true); return true;
  }
  setProject(key) {
    const app = this.app, p = projectsOf(this.def.k).find((q) => q.key === key), at = p && siteFor(app, p); if (!p) return false;
    if (at.why) { app.ui.toast(L('Стройка уже начата по другим размерам', 'The building has begun to other sizes')); return false; }
    const M1 = 1 / MODEL_SCALE, a = (p.a + 0.1) / 2 * M1, b = (p.b + 0.1) / 2 * M1; if (app.journal.pending) app.journal.commit(app.clock);
    app.journal.act('project', { key }, app.clock, () => { for (const r of app.objects.all('project')) app.objects.remove(r.id); if (!at.outline || p.base === 'strip') { for (const o of app.objects.all('outline')) app.objects.remove(o.id); app.objects.add(p.base === 'strip' ? { ...stripOutline(p, at.x, at.z), plan: true } : { type: 'outline', kind: 'rect', x0: at.x - a, z0: at.z - b, x1: at.x + a, z1: at.z + b, depth: +(350 / MODEL_SCALE).toFixed(1) }); } app.objects.add({ type: 'project', key, x: at.x, z: at.z }); });
    app.sfx?.play?.('stake'); app.rig.goal.target.set(at.x, 0.1, at.z); app.rig.goal.dist = 22 * M1; app.poke?.(); this.refresh(true); this.show(true); return true;
  }
  hireSheet(kind, opt) {
    const app = this.app, C = CREWS[kind], own = !this.job && OPTS[kind], q = app.crews.quote(kind, opt); if (!q) return; opt = own ? optOf(kind, opt) : null; const roofs = q.hand && kind === 'roof' && !q.flat && !q.begun ? STYLES : null; if (roofs) opt = arguments[1] || 'gable';
    if (q.why === 'project') { if (kind === 'mason' || plansOf(app).length || bareRects(app).length || bareStrips(app).length) this.ownSheet(); else this.projects(); return; }
    if (q.why === 'rect' || q.why === 'top' || q.why === 'lintel') { app.ui.toast(q.why === 'rect' ? L('Бригада делает прямоугольный котлован или замкнутую ленту с прямыми углами. Разметьте так или возьмите проект', 'A crew makes a rectangular pit or a closed strip with square corners. Mark one out or take a project') : q.why === 'top' ? L('Верх стен не вровень. Доложите ряд до конца', 'The top of the walls is not level. Finish the course') : L('Над проёмами нет перемычек. Сначала перемычки', 'No lintels over the openings. Lintels first')); return; }
    if (q.why && !(own && opt !== OPTS[kind][0][0])) { app.ui.toast(q.why === 'open' ? L('Сначала крыша и окна', 'First the roof and the windows') : q.why === 'space' ? L('Для бассейна нет места на участке', 'No room for the pool on the plot') : q.why === 'slab' ? L('Сначала фундамент по проекту', 'First the foundation of the project') : L('Сначала стены', 'First the walls')); return; }
    const card = (t) => (t === 0 && !C.rate[0] ? '' : `<article class="lv-card crew"><img src="${pic(kind, t)}" alt=""><div><b>${t ? L('Фирменная бригада', 'The company crew') : L('Бригада подешевле', 'The cheaper crew')}</b><p>${t ? L('Форма, свой инструмент, лазерный уровень. Работают без ошибок.', 'Uniforms, their own tools, a laser level. No mistakes.') : L('Берут меньше. Могут что-нибудь забыть, и покупатель это найдёт.', 'They charge less. They may forget something, and the buyer will find it.')}</p>
      <button class="lv-main" data-t="${t}"${q.why ? ' disabled' : ''}>${q.why ? L('Не помещается', 'It does not fit') : `${L('Нанять за', 'Hire for')} ${usd(q.usd[t])}`}</button></div></article>`);
    const box = this._sheet(`<div class="lv-head"><h2>${L(...C.name)}</h2><button class="icon" aria-label="${L('Закрыть', 'Close')}">✕</button></div><p class="lv-note">${own && kind === 'fence' ? L('Забор от улицы под ключ: столбы, бетон, заполнение, калитка и ворота для машины', 'The street fence, all of it: the posts, the concrete, the infill, the wicket and the gate for the car') : q.hand && kind === 'mason' ? L('Армопояс по верху ваших стен: доски, каркас, бетон', 'The ring beam on top of your walls: the boards, the cage, the concrete') : L(...C.job)}. ${L('Материалы оплачиваются отдельно, по ходу работы.', 'Materials are paid separately as the work goes.')}</p>${roofs || (own && !begunOf(app, kind)) ? `<div class="lv-opts" role="radiogroup">${(roofs || own).map(([k, n]) => `<button role="radio" aria-checked="${k === opt}" class="${k === opt ? 'on' : ''}" data-opt="${k}">${L(...n)}</button>`).join('')}</div>` : ''}${card(1)}${card(0)}<div class="lv-sum lv-purse"><span>${L('У вас', 'You have')}</span><b class="lv-left">${usd(app.budget.money)}</b>${(() => { const p = projectOf(app), fac = kind === 'facade', mine = app.crews.spec(kind), part = mine?.own && ({ concrete: ['earth', 'found'], mason: ['walls'], roof: ['roof'], window: ['open'] }[kind] || []).reduce((s, k) => s + materialParts(mine)[k], 0) * q.left, m = part ? part : own ? (q.why ? 0 : yardMat(app, kind, opt) * q.left) : fac ? q.size * FAC_M2 * q.left + hangOf(p) : p ? Math.max(0, materials(p) - this.spent) : 0; return m > 200 ? `<span>${own ? L('Материалы', 'Materials') : fac ? L('Материалы на фасад', 'Materials for the facade') : part ? L('Материалы', 'Materials') : L('Материалов до конца дома', 'Materials to finish the house')}</span><b>≈ ${usd(m)}</b>` : ''; })()}</div>`);
    box.querySelector('.icon').onclick = () => box.remove(); for (const b of box.querySelectorAll('[data-opt]')) b.onclick = () => this.hireSheet(kind, b.dataset.opt); for (const b of box.querySelectorAll('[data-t]')) b.onclick = () => { if (app.crews.hire(kind, +b.dataset.t, opt)) { box.remove(); this.refresh(true); } };
  }
  rentSheet(kind, R, go) {
    if (document.querySelector('.lv-buy')) return; const b = h(`<section class="lv-buy rent" data-notr><b>${L('Аренда', 'For hire')}: ${L(...R.name).toLowerCase()}</b><p>${L('Смена 10 минут игры. Топливо и доставка в цене.', 'A shift of 10 minutes of play. Fuel and delivery included.')}</p><button class="lv-main">${L('Арендовать за', 'Hire for')} ${usd(R.usd)}</button><button class="lv-ghost">${L('Не нужно', 'Not now')}</button></section>`);
    document.body.append(b); b.querySelector('.lv-ghost').onclick = () => b.remove(); b.querySelector('.lv-main').onclick = () => { b.remove(); go(); };
  }

  // (unfinished: there is concrete in the ground at least, and nobody at work on it)
  get canRaw() { return !this.job && !this.sold && !!this.st?.poured && !this.stars()[0] && !this.app.crews?.rec; }
  _final() { try { this.st = check(this.app, this.need, true); } catch (e) { console.warn('level check', e); } }

  // ---- the buyer (the client) walks round it: one thing looked at after another, what is wrong only now told, the price going down ----
  // (the order of the building; the camera goes round the house; «straight to the result» — at once)
  inspect(raw = false) {
    this.refresh(true); if (!this.st || this.sold || this.walk || (raw ? !this.canRaw : !this.stars()[0])) return; if (raw) this._final();
    const app = this.app, d = this.def, yq = d.job ? {} : Object.fromEntries(Object.keys(this.st.yard?.q || {}).map((k) => [k, 1])), q = { ...this.st.q, ...(d.job ? {} : this.st.yard?.q) }, list = WALK.filter((k) => q[k] != null), rig = app.rig;
    const at = (n) => { const seen = list.slice(0, n), only = Object.fromEntries(seen.filter((k) => !yq[k]).map((k) => [k, q[k]])), st = { ...this.st, q: only, yq: Object.fromEntries(seen.filter((k) => yq[k]).map((k) => [k, q[k]])) }; return d.job ? d.pay - payOf(d, st, 0).off : this._rest(raw ? rawPriceOf(d, st, projectOf(app)).total : priceOf(d, st, this.built).total); };
    if (!list.length) { this.finish(raw); return; }
    this.show(false); const w = (this.walk = h(`<div class="lv-walk" data-notr><section class="lv-buy"><b>${this.job ? L('Заказчик осматривает работу', 'The client looks the work over') : raw ? L('Покупатель осматривает недострой', 'The buyer looks the unfinished house over') : L('Покупатель осматривает дом', 'The buyer looks the house over')}</b><div class="lv-look" aria-live="polite"></div><div class="lv-sum"><span>${this.job ? L('Готов заплатить за работу', 'Will pay for the work') : L('Готов заплатить', 'Will pay')}</span><b class="lv-left"></b></div><button class="lv-ghost">${L('Сразу к итогу', 'Straight to the result')}</button></section></div>`));
    document.body.append(w); const look = w.querySelector('.lv-look'), sum = w.querySelector('.lv-left'), p = this.job ? null : projectOf(app), fence = d.job === 'fence', y0 = rig.goal.yaw, still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!fence) { const o = this.own; rig.goal.target.set((o?.x ?? p?.x ?? 0), 0.1 - 2.2 * M, (o?.z ?? p?.z ?? 0)); rig.goal.dist = (24 + 4 * ((p?.storeys || o?.storeys || 1) - 1)) * M; rig.goal.pitch = 0.36; } if (app.shovel) app.shovel.root.visible = false;
    const end = () => { if (this.walk !== w) return; clearTimeout(this._wt); this.walk = null; w.remove(); this.finish(raw); }, later = (f, s) => { this._wt = setTimeout(f, s * 1000); };
    const go = (i) => {
      if (this.walk !== w) return; if (i >= list.length) { end(); return; }
      const k = list[i], bad = q[k] === false, off = at(i) - at(i + 1); look.innerHTML = `<p class="on"><b>${L(...RULES[k][0])}</b><small>${L(`Смотрит, ${i + 1} из ${list.length}`, `Looking, ${i + 1} of ${list.length}`)}</small></p>`; sum.textContent = usd(at(i)); sum.classList.remove('lv-minus');
      if (!still) rig.goal.yaw = y0 + (fence ? 0.3 * Math.sin((i + 1) * 1.3) : (i + 1) / list.length * Math.PI * 2); app.poke?.();
      later(() => {
        look.innerHTML = `<p class="${bad ? 'bad' : 'ok'}"><b>${L(...RULES[k][0])}: ${bad ? L('нет', 'no') : L('в порядке', 'fine')}</b><small>${bad ? `${L(...RULES[k][1])}${off ? `. −${usd(off)}` : ''}` : ''}</small></p>`; sum.textContent = usd(at(i + 1)); sum.classList.toggle('lv-minus', bad); if (bad) app.sfx?.play?.('stake'); later(() => go(i + 1), bad ? 2.8 : 0.8);
      }, 0.9);
    };
    w.querySelector('.lv-ghost').onclick = end; go(0);
  }

  // ---- the house shown to a buyer: what is paid for it and why -------------------------------------------
  finish(raw = false) {
    this.refresh(true); if (raw) { if (!this.canRaw) return; this._final(); } const st = this.stars(), d = this.def; if ((!st[0] && !raw) || this.sold) return; if (this.job) { this._finishJob(); return; }
    const pr = projectOf(this.app), P0 = raw ? rawPriceOf(d, this.st, pr) : priceOf(d, this.st, this.built), P = { ...P0, total: this._rest(P0.total) }, todo = raw ? this.st.todo.map((k) => this.stages.find((s) => s[0] === k)) : [], money = this.app.budget.money, after = money + P.total, gain = after - (career().site?.before ?? START), bad = [...Object.entries(this.st.q), ...Object.entries(this.st.yard?.q || {})].filter(([, v]) => v === false);
    this.show(false); this.app.sfx?.play?.('till');
    const box = this._sheet(`<h2>${raw ? L('Недострой', 'Unfinished house') : L('Решение покупателя', 'The buyer\'s decision')}</h2>${raw ? `<p>${L('Покупатель достроит сам. Он платит за землю, а за сделанное — материалы и работу хорошей бригады, плюс 50 %.', 'The buyer will finish it himself. He pays for the land, and for what is done the materials and a good crew\'s work, plus 50%.')}</p>` : `<div class="lv-stars">${st.map(star).join('')}</div>`}
      <div class="lv-sum"><span>${L('Земля', 'Land')}</span><b>${usd(P.lot)}</b>${P.own ? P.list.map((q) => `<span>${ownName(q.b)}${q.b.ok ? '' : `, ${L('не достроено', 'not finished')}`}</span><b>${usd(q.usd)}</b>`).join('') + (P.area ? `<span>${L('Фасад', 'Facade')}</span><b>${P.fac ? L('есть', 'done') : L('нет', 'none')}</b>` : '') : raw ? `<span>${L('Сделанная работа', 'Work done')}</span><b>${usd(P.house)}</b>` : `<span>${L(`Дом, ${P.area.toFixed(0)} м²`, `House, ${P.area.toFixed(0)} m²`)}</span><b>${usd(P.house)}</b><span>${L('Фасад', 'Facade')}</span><b>${P.fac ? L('есть', 'done') : L('нет', 'none')}</b>`}${P.more ? `<span>${L('Другие постройки', 'Other buildings')}</span><b>${usd(P.more)}</b>` : ''}${P.off ? `<span>${L('Скидка за ошибки', 'Off for the mistakes')}</span><b class="lv-minus">−${usd(P.off)}</b>` : ''}${P.Y.items.map((q) => `<span>${L(...YARD_NAMES[q.k])}</span><b>${usd(q.usd)}</b>`).join('')}${P.Y.off ? `<span>${L('Скидка за ошибки на участке', 'Off for the mistakes on the plot')}</span><b class="lv-minus">−${usd(P.Y.off)}</b>` : ''}${P0.total > P.total ? `<span>${L(`Секции, проданные раньше: ${this.parts.length}`, `Sections sold before: ${this.parts.length}`)}</span><b class="lv-minus">−${usd(P0.total - P.total)}</b>` : ''}<span>${L('Цена', 'Price')}</span><b class="lv-left">${usd(P.total)}</b></div>
      ${todo.length ? `<div class="lv-todo"><b>${L('Не достроено, за это скидки нет', 'Not finished yet, nothing taken off for it')}</b>${todo.map(([k, name]) => `<p>${L(...name)}${this.st[k].k > 0.02 ? `: ${L('сделано', 'done')} ${Math.round(this.st[k].k * 100)} %` : ''}</p>`).join('')}</div>` : ''}
      ${bad.length ? `<div class="lv-bad"><b>${raw ? L('Ошибки, их уже закрыла следующая работа', 'Mistakes, already covered by the next work') : L('Что нашёл покупатель', 'What the buyer found')}</b>${bad.map(([k]) => `<p><b>${L(...RULES[k][0])}</b>: ${L('нет', 'missing')}. ${L(...RULES[k][1])}.</p>`).join('')}</div>` : `<p>${L('Ошибок стройки нет.', 'No building mistakes.')}</p>`}
      ${raw && P.own ? '' : raw ? `<p>${L(`Достроенным этот дом без фасада купили бы за ${usd(this._rest(priceOf(d, { ...this.st, q: this.st.q }, pr, false).total))}.`, `Finished, this house would sell for ${usd(this._rest(priceOf(d, this.st, pr, false).total))} without a facade.`)}</p>` : P.fac ? '' : `<p>${L(`С фасадом этот дом купили бы за ${usd(this._rest(priceOf(d, this.st, this.built, true).total))}.`, `With a facade this house would sell for ${usd(this._rest(priceOf(d, this.st, this.built, true).total))}.`)}</p>`}
      <p>${gain >= 0 ? L(`Прибыль с участка: ${usd(gain)}.`, `Profit on the plot: ${usd(gain)}.`) : L(`Убыток с участка: ${usd(-gain)}.`, `Loss on the plot: ${usd(-gain)}.`)}</p>
      <button class="lv-main" data-a="sell">${L(`Продать за ${usd(P.total)}`, `Sell for ${usd(P.total)}`)}</button><button class="lv-ghost" data-a="on">${L('Пока не продавать, достроить', 'Not yet, keep building')}</button>`);
    box.querySelector('[data-a=on]').onclick = () => box.remove(); box.querySelector('[data-a=sell]').onclick = () => { box.remove(); this.sell(P, st); };
  }
  sell(P, st) {
    const app = this.app, d = this.def, c = career(); if (this.sold || !c.site) return;
    const cash = Math.round(app.budget.money + P.total), top = openTo({ ...c, top: Math.max(openTo(c), P.raw || (P.own && P.area < d.area[0] * 0.9) ? 1 : d.k + 1), sold: [...c.sold, P] });
    keep({ ...c, cash, n: d.n + 1, k: plotFor(cash, top), top, site: null, sold: [...c.sold, { n: d.n, k: d.k, lot: c.site.lot ?? homeLot(d.n), ...(top > openTo(c) ? { open: top } : {}), price: P.total + this.parts.reduce((s, w) => s + w.usd, 0), profit: Math.round(cash - c.site.before), stars: st.filter(Boolean).length, ...(P.raw ? { raw: true } : {}), bad: Object.keys(this.st.q).filter((k) => this.st.q[k] === false) }] });
    app.sfx?.cash?.(); this._board(true); this._keepHome(); this.refresh(true); app.saveNow?.(true);
    app.rig.goal.target.set(2 * M, 0.1 - 2 * M, -5 * M); app.rig.goal.yaw = Math.PI - 0.5; app.rig.goal.pitch = 0.3; app.rig.goal.dist = 26 * M; app.poke?.();
    this._soldSheet();
  }
  // the house sold is taken as it stands, to be on the street from the next plot on (homeBake.js: some seconds, the screen goes on)
  _keepHome() {
    const n = this.def.n; return (this._baking ||= (async () => {
      try {
        const b = await bakeHome(this.app, n, lotOf(career().sold.find((q) => q.n === n) || { n })); if (!b) return false; await saveHome(n, b);
        const c = career(), bad = Object.keys(this.st?.q || {}).filter((k) => this.st.q[k] === false), sold = c.sold.map((q) => (q.n === n ? { ...q, bad: q.bad || bad, home: { w: b.w, d: b.d, h: b.h, out: b.out, door: b.door, yard: b.yard?.meta } } : q)); keep({ ...c, sold }); await clearHomes(standing(sold).map((q) => q.n)); return true;
      } catch (e) { console.warn('the sold house', e); return false; }
    })());
  }
  _soldSheet() {
    const q = this.sold, c = career(), nx = orderOf(c.n); if (!q) return; document.querySelector('.lv-buy')?.remove();
    const p1 = projectsOf(nx.k)[0], can = c.cash >= nx.lot, poor = c.cash < nx.lot + materials(p1), b = h(`<section class="lv-buy" data-notr><b>${q.raw ? L('Недострой продан', 'Unfinished house sold') : L('Дом продан', 'House sold')}</b><p>${q.profit >= 0 ? L(`Прибыль ${usd(q.profit)}.`, `Profit ${usd(q.profit)}.`) : L(`Убыток ${usd(-q.profit)}.`, `Loss ${usd(-q.profit)}.`)} ${L('Дом останется на улице, вы увидите его со следующего участка.', 'The house stays on the street: you will see it from the next plot.')}${q.open === nx.k ? L(` Следующая ступень: ${ORDERS[q.open - 1].what[0].toLowerCase()}.`, ` The next step: ${ORDERS[q.open - 1].what[1].toLowerCase()}.`) : ''}</p>
      <div class="lv-sum"><span>${L('На счёте', 'In the account')}</span><b class="lv-left">${usd(c.cash)}</b><span>${`${L('Следующий участок', 'Next plot')}: ${L(...nx.what).toLowerCase()}`}</span><b>${usd(nx.lot)}</b></div>
      <button class="lv-main" data-a="next">${can ? L('К следующему участку', 'To the next plot') : L('Начать карьеру заново', 'Start the career over')}</button>${can && !poor ? '' : `<button class="lv-ghost" data-a="jobs">${L('Заработать на заказах', 'Earn on jobs')}</button>`}<button class="lv-ghost" data-a="look">${L('Посмотреть на дом', 'Look at the house')}</button></section>`);
    b.querySelector('[data-a=jobs]')?.addEventListener('click', () => { b.remove(); this.choose('jobs'); });
    document.body.append(b); b.querySelector('[data-a=look]').onclick = () => b.remove(); b.querySelector('[data-a=next]').onclick = () => (can ? this.goTo(nx.id) : this.restart());
  }

  // ---- the choice: the career or the free building --------------------------------------------------------
  _sheet(html) { document.querySelector('.lv-screen')?.remove(); const b = h(`<div class="lv-screen" data-notr role="dialog"><div class="lv-in">${html}</div></div>`); document.body.append(b); return b; }
  choose(at) {
    try { localStorage.setItem('tc-levels-seen', '1'); } catch { /* private mode */ }
    const c = career(), here = this.def ? 'career' : 'free', d = orderOf(c.n), going = !!c.site, begun = going || c.sold.length > 0 || !!c.jobs || !!c.job;
    const mine = here === 'career' && !this.job, money = going && mine && this.on ? this.app.budget.money : going ? (c.site.money != null ? c.site.money + (c.pending || 0) : null) : c.cash;
    const box = this._sheet(`<div class="lv-head"><h2>${L('Во что играем?', 'How do we play?')}</h2><button class="icon" aria-label="${L('Закрыть', 'Close')}">✕</button></div>
      <article class="lv-card"><img src="assets/levels/street.jpg" alt=""><div><b>${L('Карьера', 'Career')}</b><p>${L('Купите участок, постройте дом, продайте его дороже. На прибыль — следующий участок и дом побольше.', 'Buy a plot, build a house, sell it for more. The profit buys the next plot and a bigger house.')}</p>
        <div class="lv-sum">${money != null ? `<span>${going ? L('Осталось на стройку', 'Left for the building') : L('На счёте', 'In the account')}</span><b class="lv-left">${usd(money)}</b>` : ''}${c.sold.length ? `<span>${L('Домов продано', 'Houses sold')}</span><b>${c.sold.length}</b>` : ''}<span>${going ? L('Сейчас строится', 'Being built') : L('Следующий участок', 'Next plot')}</span><b>${L(...d.what).toLowerCase()}</b></div>
        <button class="lv-main" data-go="career">${mine ? L('Продолжить', 'Continue') : begun ? L('Продолжить карьеру', 'Continue the career') : L('Начать карьеру', 'Start the career')}</button>
        ${going ? `<button class="lv-ghost" data-again="site">${L('Этот участок заново', 'This plot over again')}</button>` : ''}${begun ? `<button class="lv-ghost" data-again="all">${L('Вся карьера заново', 'The whole career over')}</button>` : ''}</div></article>
      ${this._jobCards()}
      <h3>${L('Без денег и заданий', 'No money, no tasks')}</h3>
      <article class="lv-card"><img src="assets/levels/free.jpg" alt=""><div><b>${L('Свободная стройка', 'Free building')}</b><p>${L('Ваш проект без денег и заданий. Все инструменты и материалы сразу.', 'Your own project, no money and no tasks. All the tools and materials at once.')}</p>
        <button class="lv-main" data-go="free">${here === 'free' ? L('Продолжить', 'Continue') : L('Открыть мой проект', 'Open my project')}</button></div></article>
      <h3>${L('Новые места в карьере — позже', 'New places in the career — later')}</h3>
      ${SOON.map((q) => `<article class="lv-card soon"><img src="assets/levels/${q.img}.jpg" alt=""><div><b>${L(...q.name)}</b><p>${L(...q.what)}</p></div></article>`).join('')}`);
    box.querySelector('.icon').onclick = () => box.remove();
    for (const b of box.querySelectorAll('[data-go]')) b.onclick = () => { if (b.dataset.go === here && !this.job) { box.remove(); if (this.sold) this._soldSheet(); } else this.goTo(b.dataset.go === 'free' ? '' : orderOf(c.n).id); };
    for (const b of box.querySelectorAll('[data-take]')) b.onclick = () => this.take(b.dataset.take);
    for (const b of box.querySelectorAll('[data-job]')) b.onclick = () => { if (b.dataset.job === 'on') { if (this.job) box.remove(); else this.goTo(JOB_SLOT); } else if (b.dataset.sure) this.dropJob(); else { b.dataset.sure = 1; b.textContent = L('Точно? За работу не заплатят', 'Sure? The work will not be paid'); b.classList.add('warn'); } };
    if (at === 'jobs') box.scrollTop = Math.max(0, box.querySelector('#lv-jobs').offsetTop - 20);
    for (const b of box.querySelectorAll('[data-again]')) b.onclick = () => { if (b.dataset.sure) { if (b.dataset.again === 'all') this.restart(); else this.siteOver(); } else { b.dataset.sure = 1; b.textContent = b.dataset.again === 'all' ? L('Стереть карьеру: дома и деньги?', 'Erase the career, the houses and the money?') : L('Стереть этот дом? Деньги вернутся', 'Erase this house? The money comes back'); b.classList.add('warn'); } };
  }
  // (this plot over again: as before it was bought; the whole career — from the first plot)
  async siteOver() { const c = career(), d = orderOf(c.n); if (c.site) keep({ ...c, cash: c.site.before + (c.pending || 0), pending: 0, site: null }); await this.goTo(d.id, true); }
  async restart() { await this._baking; await clearHomes().catch(() => {}); const c = career(); if (!this.job) await clearSlot(JOB_SLOT).catch(() => {}); for (const n of new Set([c.n, c.n - 1])) if (n > 0 && orderOf(n).id !== slot()) await clearSlot(orderOf(n).id).catch(() => {}); try { localStorage.removeItem(CK); } catch { /* private mode */ } const on = slot(); if (on && on !== 'l1') { this.app.ready = false; await clearSlot(on).catch(() => {}); } await this.goTo('l1', true); }
  // (to another plot: this one saved, the game opened anew on the other — its whole state fresh, the phone's memory too)
  async goTo(id, over = false) {
    const app = this.app; if (this._going) return false; this._going = true;
    try {
      if (this._baking) await this._baking;
      if (this.on && !this.job && !this.sold) { const c = career(); if (c.site) keep({ ...c, site: { ...c.site, money: Math.round(app.budget.money) } }); }   // (for the menu, seen from the other mode)
      if (app.ready && !(over && slot() === id)) await app.saveNow(true);
      app.ready = false;   // (nothing written from here on: the slot is changing)
      if (over) await clearSlot(id);
      chooseSlot(id); location.reload(); return true;
    } catch (e) { console.warn(e); this._going = false; app.ready = true; app.ui.toast(L('Не удалось сохранить проект — остаёмся здесь', 'Could not save the project — staying here')); return false; }
  }
}

// (the same board for the street's empty lots: no price on it — parts for its instances, in metres)
function signParts() {
  const g = signMesh(null), out = []; for (const o of g.children) { o.updateMatrix(); const q = o.geometry.clone().applyMatrix4(o.matrix).scale(MODEL_SCALE, MODEL_SCALE, MODEL_SCALE); out.push({ g: q, m: o.material }); o.geometry.dispose(); } return out;
}
// the board on the plot: two posts, a plywood sheet, the price — to be read from the street and from the plot
function signMesh(d, sold = false) {
  const g = new THREE.Group(), c = document.createElement('canvas'); c.width = 768; c.height = 512; const q = c.getContext('2d');
  q.fillStyle = '#f4efe4'; q.fillRect(0, 0, 768, 512); q.fillStyle = sold ? '#2f6b3a' : '#b5341f'; q.fillRect(0, 0, 768, 150); q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillStyle = '#fff'; q.font = '700 84px system-ui, sans-serif'; q.fillText(sold ? L('ПРОДАНО', 'SOLD') : L('ПРОДАЁТСЯ', 'FOR SALE'), 384, 80);
  q.fillStyle = '#23211d'; q.font = '700 128px system-ui, sans-serif'; if (!d) { q.fillText(L('УЧАСТОК', 'PLOT'), 384, 270); q.font = '500 58px system-ui, sans-serif'; q.fillText(L('под застройку', 'to build on'), 384, 410); } else q.fillText(sold ? `${d.size.join(' × ')} ${L('м', 'm')}`.replace(/\./g, L(',', '.')) : usd(d.lot), 384, 270); q.font = '500 58px system-ui, sans-serif'; if (d) q.fillText(sold ? L('дом с участком', 'house and plot') : L('под застройку', 'to build on'), 384, 410);
  for (const x of [42, 726]) for (const y of [40, 256, 472]) { q.fillStyle = '#6d6a64'; q.beginPath(); q.arc(x, y, 3, 0, 7); q.fill(); }   // (the screws)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const wood = new THREE.MeshStandardMaterial({ color: 0x9a7a52, roughness: 0.9 }), face = new THREE.MeshStandardMaterial({ map: t, roughness: 0.7 }), earth = new THREE.MeshStandardMaterial({ color: 0x4a3a28, roughness: 1 });
  const add = (geo, m, x, y, z, ry = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x * M, y * M, z * M); o.rotation.y = ry; o.castShadow = o.receiveShadow = true; g.add(o); };
  // (the posts driven in, a sheet screwed on their face, one on their back; the ground trodden round them)
  for (const s of [-1, 1]) { add(new THREE.BoxGeometry(0.09 * M, 2.61 * M, 0.09 * M), wood, s * 1.05, 1.205, 0); const o = new THREE.CircleGeometry(0.15 * M, 14).rotateX(-Math.PI / 2); add(o, earth, s * 1.05, 0.012, 0); }
  for (const s of [-1, 1]) { add(new THREE.BoxGeometry(2.4 * M, 1.6 * M, 0.02 * M), wood, 0, 1.75, s * 0.055); add(new THREE.PlaneGeometry(2.36 * M, 1.56 * M), face, 0, 1.75, s * 0.067, s > 0 ? 0 : Math.PI); }
  g.name = 'for-sale'; return g;
}
