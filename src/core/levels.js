import * as THREE from 'three';
import { MODEL_SCALE, TRAY } from '../config.js';
import { LANG } from '../i18n/i18n.js';
import { slot, chooseSlot, clearSlot } from './storage.js';
import { check } from './levelChecks.js';

// The two ways to play (the owner, 2026-12-22: «сделай 2 режима — свободная стройка и карьера»; «симулировать игру девелопера: сначала
// маленький домик построил и продал … и постепенно всё больше»):
//   free building — the project as it always was, no money, no tasks;
//   the career — one account: a plot bought, a house built on it with the money left, handed over, sold; the profit buys the next plot, a
//     bigger house on it. One site at a time: while it goes on the money is the site's budget; sold, it is the account's (localStorage).
// Every site has a plot of its own (storage.js: slots); the free building is never touched. What is done is read off the plot
// (levelChecks.js); the order is advised, nothing is locked. Three stars: the house stands; built right; within the plan of the costs.
const L = (ru, en) => (LANG === 'en' ? en : ru);
const M = 1 / MODEL_SCALE, usd = (v) => `$${Math.round(v).toLocaleString('en-US')}`;

export const START = 30000, RATE = 480;   // the money to begin with; what a buyer pays for a m² of house on the street (USD)
// the orders, a bigger one each time; after the last — the last again. cost — the foreman's estimate at the game's prices (6 × 8 m: $13 200, by
// the test that builds it), plan — with a margin for a novice: the third star
const ORDERS = [
  { size: [6, 8], area: [40, 62], windows: 3, lot: 12000, plan: 18000 },
  { size: [7, 10], area: [62, 84], windows: 4, lot: 15000, plan: 24000 },
  { size: [8, 11], area: [80, 104], windows: 5, lot: 18000, plan: 29000 },
];
export function orderOf(n) {
  const o = ORDERS[Math.min(n, ORDERS.length) - 1], [a, b] = o.size;
  return { ...o, n, id: n === 1 ? 'l1' : `c${n}`, place: 'street', name: ['Улица', 'Street'], what: [`Одноэтажный дом ${a} × ${b} м`, `A one-storey house, ${a} × ${b} m`], need: { area: o.area, high: 2.4, masonry: Math.round((a + b) * 1.15), windows: o.windows } };
}
const nOf = (slotName) => (slotName === 'l1' ? 1 : +(/^c(\d+)$/.exec(slotName)?.[1] || 0));
const SOON = [{ img: 'lake', name: ['У озера', 'By the lake'], what: ['Дома с террасой', 'Houses with a terrace'] }, { img: 'snow', name: ['Зимний парк', 'Winter park'], what: ['Тёплые дома в два этажа', 'Warm two-storey houses'] }];
// what a buyer pays: the plot, the house by its area; each mistake takes off an eighth of the house
export function priceOf(d, st) {
  const area = Math.min(d.area[1], st.plan || d.size[0] * d.size[1]), house = Math.round(area * RATE / 10) * 10, bad = Object.values(st.q).filter((v) => v === false).length, off = Math.round(house * Math.min(0.6, bad * 0.125) / 10) * 10;
  return { area, house, bad, off, lot: d.lot, total: d.lot + house - off };
}
// the career: { cash, n (the order that is on or next), site: { before } | null, sold: [{ n, price, profit, stars }] }
const CK = 'tc-career';
export function career() { try { const c = JSON.parse(localStorage.getItem(CK)); if (c && c.cash != null) return c; } catch { /* none yet */ } return { cash: START, n: 1, site: null, sold: [] }; }
const keep = (c) => { try { localStorage.setItem(CK, JSON.stringify(c)); } catch { /* private mode */ } return c; };
// the stages: [key, name, what to do, the menu's group it is done in, the rules that go with it]
const STAGES = [
  ['mark', ['Разметка', 'Setting out'], ['Прямоугольник по размеру дома. Дальше по нему пойдут яма, доски и бетон.', 'A rectangle the size of the house. The pit, the boards and the concrete follow it.'], 'mark', []],
  ['earth', ['Котлован и подушка', 'Pit and bed'], ['Снимите 35 см земли внутри контура. Насыпьте 15 см песка и 10 см щебня, пройдите виброплитой.', 'Take off 35 cm of soil inside the outline. Put in 15 cm of sand and 10 cm of gravel, go over it with the plate compactor.'], 'earth', ['compact']],
  ['found', ['Фундамент', 'Foundation'], ['Доски по контуру, каркас из арматуры, потом бетон слоем 25 см.', 'Boards round the outline, a cage of rebar, then 25 cm of concrete.'], 'found', ['rebar']],
  ['walls', ['Стены', 'Walls'], ['Купите поддоны газоблока. Раскатайте гидроизоляцию по бетону, затем кладите 11 рядов со сдвигом швов.', 'Buy pallets of blocks. Roll out the damp-proof course on the concrete, then lay 11 courses, the joints staggered.'], 'walls', ['dpc', 'bond', 'lintel']],
  ['roof', ['Крыша', 'Roof'], ['По верху стен залейте армопояс. Потом скатная крыша снизу вверх: от мауэрлата до листа. Или плита с плоской кровлей.', 'Cast a ring beam on top of the walls. Then a pitched roof from the wall plate up to the sheets. Or a slab with a flat roof.'], 'roofG', ['belt']],
  ['open', ['Окна и дверь', 'Windows and door'], ['Дверь и окна.', 'The door and the windows.'], 'winG', []],
];
const RULES = {
  compact: [['Подушка уплотнена', 'The bed is compacted'], ['Рыхлая подушка просядет, по стенам пойдут трещины', 'A loose bed settles, and the walls crack']],
  rebar: [['Каркас в бетоне', 'Rebar in the concrete'], ['Плита без арматуры лопнет при первой осадке', 'A slab without rebar cracks as soon as it settles']],
  dpc: [['Гидроизоляция под стеной', 'Damp-proof course under the walls'], ['Без неё стена тянет воду из бетона: сырость и плесень внизу', 'Without it the wall draws water from the concrete: damp and mould']],
  bond: [['Швы вразбежку', 'Joints staggered'], ['Шов над швом — готовая трещина', 'A joint over a joint is a crack waiting']],
  lintel: [['Перемычки над проёмами', 'Lintels over the openings'], ['Блоки над окном ничем не держатся', 'Nothing holds the blocks over the window']],
  belt: [['Армопояс под крышей', 'Ring beam under the roof'], ['Крыша распирает стены, а стянуть их нечем', 'The roof pushes the walls apart and nothing ties them']],
};

const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const star = (on) => `<svg class="lv-star${on ? ' on' : ''}" viewBox="0 0 24 24"><path d="M12 3l2.7 5.8 6.3.8-4.6 4.4 1.2 6.3L12 17.2 6.4 20.3l1.2-6.3L3 9.6l6.3-.8z"/></svg>`;

export class Levels {
  constructor(app) { this.app = app; this.st = null; this.open = false; this._t = 0; }
  get def() { const n = nOf(slot()); return n ? orderOf(n) : null; }
  get sold() { const d = this.def; return d ? career().sold.find((q) => q.n === d.n) || null : null; }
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
    if (fresh) { for (const o of this.app.objects.all('outline')) this.app.objects.remove(o.id); this.app.journal.done = []; this.app.journal.undone = []; }
    this.app.settings.backdrop = d.place; this.app.settings.propsSeeded = fresh ? false : this.app.settings.propsSeeded;
  }
  mount() {
    const ui = document.getElementById('ui');
    if (!this.card) { this.card = h('<button id="task" class="task" data-notr hidden></button>'); ui.append(this.card); this.card.onclick = () => this.show(!this.open); }
    if (!this.panel) { this.panel = h('<section id="task-panel" class="task-panel" data-notr hidden></section>'); ui.append(this.panel); }
    const menu = document.querySelector('#menu .sheet-head');
    if (menu && !document.getElementById('open-levels')) { const b = h(`<div class="buttons lv-open"><button id="open-levels" data-notr>🏠 ${L('Карьера и свободная стройка', 'Career and free building')}</button></div>`); menu.after(b); b.firstElementChild.onclick = () => { document.getElementById('menu').hidden = true; this.choose(); }; }
    // (a site begun before there was a career — 421: its money is the account's now)
    if (this.on && !career().site && !this.sold) keep({ ...career(), n: this.def.n, cash: 0, site: { before: (this.app.budget.rec?.start ?? 0) + this.def.lot } });
    if (this.sold) { this._board(true); this.refresh(true); this._soldSheet(); } else if (this.def && !this.rec) this._forSale(); else this.refresh(true);
    // (the first start since there are levels: what the game offers, once; not under the tests)
    let seen = true; try { seen = !!localStorage.getItem('tc-levels-seen'); } catch { /* private mode */ }
    if (!seen && !this.def && !navigator.webdriver && !this.app.filmMode) setTimeout(() => this.choose(), 900);
  }

  // ---- the plot for sale: seen from above, a board at its front ------------------------------------
  _forSale() {
    const app = this.app, d = this.def, rig = app.rig;
    this.card.hidden = true;
    this._board(false);
    // (the sheet covers the lower half of the screen: the board and the plot above it)
    rig.setState({ target: [2.5 * M, 0.1 - 2.6 * M, -7 * M], yaw: Math.PI - 0.5, pitch: 0.5, dist: 46 * M });
    rig.goal.dist = 21 * M; rig.goal.pitch = 0.33; if (app.shovel) app.shovel.root.visible = false; app.poke?.();
    document.getElementById('ui').classList.add('buying');
    this.buy = h(`<section class="lv-buy" data-notr><b>${L(...d.name)}</b><p>${L(...d.what)}.</p>
      <div class="lv-sum"><span>${L('У вас', 'You have')}</span><b>${usd(career().cash)}</b><span>${L('Участок 35 × 27 м', 'Plot, 35 × 27 m')}</span><b>−${usd(d.lot)}</b><span>${L('Останется на дом', 'Left for the house')}</span><b class="lv-left">${usd(career().cash - d.lot)}</b><span>${L('Дом обычно стоит', 'A house usually costs')}</span><b>≈ ${usd(d.plan * 0.75)}</b></div>
      <button class="lv-main">${L(`Купить участок за ${usd(d.lot)}`, `Buy the plot for ${usd(d.lot)}`)}</button><button class="lv-ghost">${L('В меню', 'To the menu')}</button></section>`);
    document.body.append(this.buy);
    this.buy.querySelector('.lv-main').onclick = () => this._buy(); this.buy.querySelector('.lv-ghost').onclick = () => this.choose();
  }
  _board(sold) { this._boardOff(); this.sign = signMesh(this.def, sold); this.sign.position.set(4.6 * M, TRAY.soil, -(TRAY.innerZ / 2) + 1.4 * M); this.app.scene.add(this.sign); }
  _boardOff() {
    const g = this.sign, app = this.app; if (!g) return; this.sign = null; app.scene.remove(g);
    // (its materials let go only when the shaders' background warm-up is over: disposed under it, three's poll threw — as backdrop.js)
    const gone = () => g.traverse((o) => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); }); if (app.warming) app.warming.then(gone); else gone();
  }
  _buy() {
    const app = this.app, d = this.def, c = career(); if (this.rec) return;
    if (c.cash < d.lot) { app.ui.toast(L('Не хватает денег на участок', 'Not enough money for the plot')); return; }
    const left = c.cash - d.lot; keep({ ...c, n: d.n, cash: 0, site: { before: c.cash } });
    if (d.n > 1) clearSlot(orderOf(d.n - 1).id).catch(() => {});   // (the house sold before it: its place on the phone given back)
    app.objects.add({ type: 'level', id: undefined, level: d.id, t: app.clock }); app.objects.add({ type: 'budget', money: left, start: left });
    this.buy?.remove(); this.buy = null; document.getElementById('ui').classList.remove('buying');
    this._boardOff();
    app.sfx?.cash?.(); app.budget.refresh();
    app.rig.goal.target.set(0, 0.1, 0); app.rig.goal.dist = 24 * M; app.rig.goal.pitch = 0.55; app.rig.goal.yaw = 0.45; app.poke?.();
    app.scheduleSave?.(); app.saveNow?.(true); this.refresh(true); this.show(true);
  }

  // ---- the task: read off the plot when something changed ------------------------------------------
  changed() { if (!this.on) return; clearTimeout(this._t); this._t = setTimeout(() => this.refresh(), 700); }
  refresh(now = false) {
    if (!this.card) return; const on = this.on; this.card.hidden = !on; if (!on) { this.panel.hidden = true; return; }
    // (not while the hand works: it looks over the whole plot)
    if (!now && (this.app.journal.pending || this.app.busy?.())) { this.changed(); return; }
    try { this.st = check(this.app, this.def.need); } catch (e) { console.warn('level check', e); return; }
    const was = this._ok, ok = STAGES.map(([k]) => this.st[k].ok); this._ok = ok;
    if (was) { const i = ok.findIndex((v, n) => v && !was[n]); if (i >= 0) { this.app.ui.toast(L(`Готово: ${STAGES[i][1][0]}`, `Done: ${STAGES[i][1][1]}`)); this.app.sfx?.play?.('till'); } }
    this._draw();
  }
  get next() { const i = STAGES.findIndex(([k]) => !this.st?.[k].ok); return i < 0 ? STAGES.length : i; }
  stars() { const s = this.st, all = STAGES.every(([k]) => s[k].ok); return [all, all && !Object.values(s.q).includes(false), all && this.spent <= this.def.plan]; }
  get spent() { const b = this.app.budget.rec; return b ? b.start - b.money : 0; }
  show(on) { this.open = on; this._draw(); }
  _draw() {
    const n = this.next, all = n === STAGES.length, s = this.st; if (!s) return;
    if (this.sold) { this.card.innerHTML = `<b>${L('Дом продан', 'House sold')}</b><small>${L('Дальше', 'Next')}</small>`; this.card.classList.add('ready'); this.panel.hidden = true; if (this.open) { this.open = false; this._soldSheet(); } return; }
    const bad = Object.values(s.q).filter((v) => v === false).length;
    this.card.innerHTML = all ? `<b>${L('Дом готов', 'The house is ready')}</b><small>${L('Продать', 'Sell it')}</small>` : `<b>${n + 1}. ${L(...STAGES[n][1])}</b><small>${n + 1} ${L('из', 'of')} ${STAGES.length}${bad ? ` · ${L('ошибок', 'mistakes')}: ${bad}` : ''}</small><i style="width:${Math.round(100 * s[STAGES[n][0]].k)}%"></i>`;
    this.card.classList.toggle('ready', all); this.card.setAttribute('aria-expanded', this.open);
    this.panel.hidden = !this.open; if (!this.open) return;
    const row = ([k, name, what, group, rules], i) => {
      const q = s[k], cur = i === n;
      return `<li class="${q.ok ? 'done' : cur ? 'cur' : ''}"><div class="lv-st"><span class="lv-tick">${q.ok ? '✓' : i + 1}</span><b>${L(...name)}</b>${!q.ok && q.k > 0.02 ? `<em>${Math.round(q.k * 100)} %</em>` : ''}</div>${cur ? `<p>${name[1] === 'Setting out' ? `${L(`${this.def.size[0]} × ${this.def.size[1]} м.`, `${this.def.size[0]} × ${this.def.size[1]} m.`)} ` : ''}${L(...what)}${k === 'open' ? ` ${L(`Окон — не меньше ${this.def.need.windows}.`, `At least ${this.def.need.windows} windows.`)}` : ''}</p>` : ''}
        ${rules.filter((r) => cur || s.q[r] != null).map((r) => `<div class="lv-rule ${s.q[r] === true ? 'ok' : s.q[r] === false ? 'bad' : ''}">${L(...RULES[r][0])}${s.q[r] === false ? `<small>${L(...RULES[r][1])}</small>` : ''}</div>`).join('')}
        ${cur ? `<button class="lv-go" data-go="${group}">${L('Открыть инструмент', 'Open the tool')}</button>` : ''}</li>`; };
    this.panel.innerHTML = `<div class="lv-head"><b>${L(...this.def.what)}</b><button class="icon" aria-label="${L('Закрыть', 'Close')}">✕</button></div>
      <ol>${STAGES.map(row).join('')}</ol>
      <div class="lv-foot">${this.stars().map((on, i) => `<span>${star(on)}${[L('дом сдан', 'house built'), L('без ошибок', 'no mistakes'), L(`до ${usd(this.def.plan)}`, `under ${usd(this.def.plan)}`)][i]}</span>`).join('')}</div>
      ${all ? `<button class="lv-main">${L('Показать покупателю', 'Show it to a buyer')}</button>` : ''}`;
    this.panel.querySelector('.icon').onclick = () => this.show(false);
    this.panel.querySelector('.lv-go')?.addEventListener('click', (e) => { const g = e.currentTarget.dataset.go; this.show(false); this.app.ui.openGroup(g); });
    this.panel.querySelector('.lv-main')?.addEventListener('click', () => this.finish());
  }

  // ---- the house shown to a buyer: what is paid for it and why -------------------------------------------
  finish() {
    this.refresh(true); const st = this.stars(), d = this.def; if (!st[0] || this.sold) return;
    const P = priceOf(d, this.st), money = this.app.budget.money, after = money + P.total, gain = after - (career().site?.before ?? START), bad = Object.entries(this.st.q).filter(([, v]) => v === false);
    this.show(false); this.app.sfx?.play?.('till');
    const box = this._sheet(`<h2>${L('Покупатель смотрит дом', 'A buyer looks at the house')}</h2><div class="lv-stars">${st.map(star).join('')}</div>
      <div class="lv-sum"><span>${L('Участок', 'Plot')}</span><b>${usd(P.lot)}</b><span>${L(`Дом, ${P.area.toFixed(0)} м²`, `House, ${P.area.toFixed(0)} m²`)}</span><b>${usd(P.house)}</b>${P.off ? `<span>${L('Скидка за ошибки', 'Off for the mistakes')}</span><b class="lv-minus">−${usd(P.off)}</b>` : ''}<span>${L('Цена', 'Price')}</span><b class="lv-left">${usd(P.total)}</b></div>
      ${bad.length ? `<div class="lv-bad"><b>${L('Что нашёл покупатель', 'What the buyer found')}</b>${bad.map(([k]) => `<p><b>${L(...RULES[k][0])}</b>: ${L('нет', 'missing')}. ${L(...RULES[k][1])}.</p>`).join('')}</div>` : `<p>${L('Ошибок стройки нет.', 'No building mistakes.')}</p>`}
      <p>${gain >= 0 ? L(`Прибыль с участка: ${usd(gain)}.`, `Profit on the plot: ${usd(gain)}.`) : L(`Убыток с участка: ${usd(-gain)}.`, `Loss on the plot: ${usd(-gain)}.`)}</p>
      <button class="lv-main" data-a="sell">${L(`Продать за ${usd(P.total)}`, `Sell for ${usd(P.total)}`)}</button><button class="lv-ghost" data-a="on">${L('Пока не продавать, достроить', 'Not yet, keep building')}</button>`);
    box.querySelector('[data-a=on]').onclick = () => box.remove(); box.querySelector('[data-a=sell]').onclick = () => { box.remove(); this.sell(P, st); };
  }
  sell(P, st) {
    const app = this.app, d = this.def, c = career(); if (this.sold || !c.site) return;
    const cash = Math.round(app.budget.money + P.total);
    keep({ ...c, cash, n: d.n + 1, site: null, sold: [...c.sold, { n: d.n, price: P.total, profit: Math.round(cash - c.site.before), stars: st.filter(Boolean).length }] });
    app.sfx?.cash?.(); this._board(true); this.refresh(true); app.saveNow?.(true);
    app.rig.goal.target.set(2 * M, 0.1 - 2 * M, -5 * M); app.rig.goal.yaw = Math.PI - 0.5; app.rig.goal.pitch = 0.3; app.rig.goal.dist = 26 * M; app.poke?.();
    this._soldSheet();
  }
  _soldSheet() {
    const q = this.sold, c = career(), nx = orderOf(c.n); if (!q) return; document.querySelector('.lv-buy')?.remove();
    const can = c.cash >= nx.lot, b = h(`<section class="lv-buy" data-notr><b>${L('Дом продан', 'House sold')}</b><p>${q.profit >= 0 ? L(`Прибыль ${usd(q.profit)}.`, `Profit ${usd(q.profit)}.`) : L(`Убыток ${usd(-q.profit)}.`, `Loss ${usd(-q.profit)}.`)}</p>
      <div class="lv-sum"><span>${L('На счёте', 'In the account')}</span><b class="lv-left">${usd(c.cash)}</b><span>${L(`Следующий участок: дом ${nx.size[0]} × ${nx.size[1]} м`, `Next plot: a house ${nx.size[0]} × ${nx.size[1]} m`)}</span><b>${usd(nx.lot)}</b></div>
      <button class="lv-main" data-a="next">${can ? L('К следующему участку', 'To the next plot') : L('Начать карьеру заново', 'Start the career over')}</button><button class="lv-ghost" data-a="look">${L('Посмотреть на дом', 'Look at the house')}</button></section>`);
    document.body.append(b); b.querySelector('[data-a=look]').onclick = () => b.remove(); b.querySelector('[data-a=next]').onclick = () => (can ? this.goTo(nx.id) : this.restart());
  }

  // ---- the choice: the career or the free building --------------------------------------------------------
  _sheet(html) { document.querySelector('.lv-screen')?.remove(); const b = h(`<div class="lv-screen" data-notr role="dialog"><div class="lv-in">${html}</div></div>`); document.body.append(b); return b; }
  choose() {
    try { localStorage.setItem('tc-levels-seen', '1'); } catch { /* private mode */ }
    const c = career(), here = this.def ? 'career' : 'free', d = orderOf(c.n), going = !!c.site, begun = going || c.sold.length > 0;
    const money = going && this.on ? this.app.budget.money : going ? c.site.money ?? null : c.cash;
    const box = this._sheet(`<div class="lv-head"><h2>${L('Во что играем?', 'How do we play?')}</h2><button class="icon" aria-label="${L('Закрыть', 'Close')}">✕</button></div>
      <article class="lv-card"><img src="assets/levels/street.jpg" alt=""><div><b>${L('Карьера', 'Career')}</b><p>${L('Купите участок, постройте дом, продайте его дороже. На прибыль — следующий участок и дом побольше.', 'Buy a plot, build a house, sell it for more. The profit buys the next plot and a bigger house.')}</p>
        <div class="lv-sum">${money != null ? `<span>${going ? L('Осталось на стройку', 'Left for the building') : L('На счёте', 'In the account')}</span><b class="lv-left">${usd(money)}</b>` : ''}${c.sold.length ? `<span>${L('Домов продано', 'Houses sold')}</span><b>${c.sold.length}</b>` : ''}<span>${going ? L('Сейчас строится', 'Being built') : L('Следующий участок', 'Next plot')}</span><b>${L(`дом ${d.size[0]} × ${d.size[1]} м`, `house ${d.size[0]} × ${d.size[1]} m`)}</b></div>
        <button class="lv-main" data-go="career">${here === 'career' ? L('Продолжить', 'Continue') : begun ? L('Продолжить карьеру', 'Continue the career') : L('Начать карьеру', 'Start the career')}</button>
        ${going ? `<button class="lv-ghost" data-again="site">${L('Этот участок заново', 'This plot over again')}</button>` : ''}${begun ? `<button class="lv-ghost" data-again="all">${L('Вся карьера заново', 'The whole career over')}</button>` : ''}</div></article>
      <article class="lv-card"><img src="assets/levels/free.jpg" alt=""><div><b>${L('Свободная стройка', 'Free building')}</b><p>${L('Ваш проект без денег и заданий. Все инструменты и материалы сразу.', 'Your own project, no money and no tasks. All the tools and materials at once.')}</p>
        <button class="lv-main" data-go="free">${here === 'free' ? L('Продолжить', 'Continue') : L('Открыть мой проект', 'Open my project')}</button></div></article>
      <h3>${L('Новые места в карьере — позже', 'New places in the career — later')}</h3>
      ${SOON.map((q) => `<article class="lv-card soon"><img src="assets/levels/${q.img}.jpg" alt=""><div><b>${L(...q.name)}</b><p>${L(...q.what)}</p></div></article>`).join('')}`);
    box.querySelector('.icon').onclick = () => box.remove();
    for (const b of box.querySelectorAll('[data-go]')) b.onclick = () => { if (b.dataset.go === here) { box.remove(); if (this.sold) this._soldSheet(); } else this.goTo(b.dataset.go === 'free' ? '' : orderOf(c.n).id); };
    for (const b of box.querySelectorAll('[data-again]')) b.onclick = () => { if (b.dataset.sure) { if (b.dataset.again === 'all') this.restart(); else this.siteOver(); } else { b.dataset.sure = 1; b.textContent = b.dataset.again === 'all' ? L('Стереть карьеру: дома и деньги?', 'Erase the career, the houses and the money?') : L('Стереть этот дом? Деньги вернутся', 'Erase this house? The money comes back'); b.classList.add('warn'); } };
  }
  // (this plot over again: as before it was bought; the whole career — from the first plot)
  async siteOver() { const c = career(), d = orderOf(c.n); if (c.site) keep({ ...c, cash: c.site.before, site: null }); await this.goTo(d.id, true); }
  async restart() { const c = career(); for (const n of new Set([c.n, c.n - 1])) if (n > 0 && orderOf(n).id !== slot()) await clearSlot(orderOf(n).id).catch(() => {}); try { localStorage.removeItem(CK); } catch { /* private mode */ } const on = slot(); if (on && on !== 'l1') { this.app.ready = false; await clearSlot(on).catch(() => {}); } await this.goTo('l1', true); }
  // (to another plot: this one saved, the game opened anew on the other — its whole state fresh, the phone's memory too)
  async goTo(id, over = false) {
    const app = this.app; if (this._going) return; this._going = true;
    try {
      if (this.on) { const c = career(); if (c.site) keep({ ...c, site: { ...c.site, money: Math.round(app.budget.money) } }); }   // (for the menu, seen from the other mode)
      if (!(over && (slot() === id || this.def))) await app.saveNow(true);
      app.ready = false;   // (nothing written from here on: the slot is changing)
      if (over) await clearSlot(id);
      chooseSlot(id); location.reload();
    } catch (e) { console.warn(e); this._going = false; app.ready = true; app.ui.toast(L('Не удалось сохранить проект — остаёмся здесь', 'Could not save the project — staying here')); }
  }
}

// the board on the plot: two posts, a plywood sheet, the price — to be read from the street and from the plot
function signMesh(d, sold = false) {
  const g = new THREE.Group(), c = document.createElement('canvas'); c.width = 768; c.height = 512; const q = c.getContext('2d');
  q.fillStyle = '#f4efe4'; q.fillRect(0, 0, 768, 512); q.fillStyle = sold ? '#2f6b3a' : '#b5341f'; q.fillRect(0, 0, 768, 150); q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillStyle = '#fff'; q.font = '700 84px system-ui, sans-serif'; q.fillText(sold ? L('ПРОДАНО', 'SOLD') : L('ПРОДАЁТСЯ', 'FOR SALE'), 384, 80);
  q.fillStyle = '#23211d'; q.font = '700 128px system-ui, sans-serif'; q.fillText(sold ? L(`${d.size[0]} × ${d.size[1]} м`, `${d.size[0]} × ${d.size[1]} m`) : usd(d.lot), 384, 270); q.font = '500 58px system-ui, sans-serif'; q.fillText(sold ? L('дом с участком', 'house and plot') : L('участок 35 × 27 м', 'plot 35 × 27 m'), 384, 410);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const wood = new THREE.MeshStandardMaterial({ color: 0x9a7a52, roughness: 0.9 }), face = new THREE.MeshStandardMaterial({ map: t, roughness: 0.7 });
  const add = (geo, m, x, y, z, ry = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x * M, y * M, z * M); o.rotation.y = ry; o.castShadow = o.receiveShadow = true; g.add(o); };
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.09 * M, 2.5 * M, 0.09 * M), wood, s * 1.05, 1.25, 0);
  add(new THREE.BoxGeometry(2.4 * M, 1.6 * M, 0.02 * M), wood, 0, 1.75, 0); add(new THREE.PlaneGeometry(2.36 * M, 1.56 * M), face, 0, 1.75, 0.012); add(new THREE.PlaneGeometry(2.36 * M, 1.56 * M), face, 0, 1.75, -0.012, Math.PI);
  g.name = 'for-sale'; return g;
}
