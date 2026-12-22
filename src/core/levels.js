import * as THREE from 'three';
import { MODEL_SCALE, TRAY } from '../config.js';
import { LANG } from '../i18n/i18n.js';
import { slot, chooseSlot, clearSlot } from './storage.js';
import { check } from './levelChecks.js';

// The levels (the owner, 2026-12-22: «открыта сначала только 1 локация, строить там нужно небольшой дом, на определённый бюджет»):
// a place, a plot bought in it, a small house to build with the money left. Each level has a plot of its own (storage.js: slots) —
// the free building is never touched. What is done is read off the plot (levelChecks.js); the order is advised, nothing is locked:
// it is a site, not a corridor. Three stars: the house stands; built right; within the budget.
const L = (ru, en) => (LANG === 'en' ? en : ru);
const M = 1 / MODEL_SCALE, usd = (v) => `$${Math.round(v).toLocaleString('en-US')}`;

export const LEVELS = [
  { id: 'l1', place: 'street', img: 'street', name: ['Улица', 'Street'], what: ['Одноэтажный дом 6 × 8 м', 'A one-storey house, 6 × 8 m'], money: 30000, lot: 12000,
    // (the foreman's estimate at the game's prices: about $14 000 — a novice has $18 000)
    need: { area: [40, 64], high: 2.4, masonry: 16, windows: 3 } },
  { id: 'l2', soon: true, img: 'lake', name: ['У озера', 'By the lake'], what: ['Дом с террасой', 'A house with a terrace'], lot: 24000 },
  { id: 'l3', soon: true, img: 'snow', name: ['Зимний парк', 'Winter park'], what: ['Тёплый дом в два этажа', 'A warm two-storey house'], lot: 36000 },
];
// the stages: [key, name, what to do, the menu's group it is done in, the rules that go with it]
const STAGES = [
  ['mark', ['Разметка', 'Setting out'], ['Прямоугольник примерно 6 × 8 м. Дальше по нему пойдут яма, доски и бетон.', 'A rectangle of about 6 × 8 m. The pit, the boards and the concrete follow it.'], 'mark', []],
  ['earth', ['Котлован и подушка', 'Pit and bed'], ['Снимите 35 см земли внутри контура. Насыпьте 15 см песка и 10 см щебня, пройдите виброплитой.', 'Take off 35 cm of soil inside the outline. Put in 15 cm of sand and 10 cm of gravel, go over it with the plate compactor.'], 'earth', ['compact']],
  ['found', ['Фундамент', 'Foundation'], ['Доски по контуру, каркас из арматуры, потом бетон слоем 25 см.', 'Boards round the outline, a cage of rebar, then 25 cm of concrete.'], 'found', ['rebar']],
  ['walls', ['Стены', 'Walls'], ['Купите поддоны газоблока. Раскатайте гидроизоляцию по бетону, затем кладите 11 рядов со сдвигом швов.', 'Buy pallets of blocks. Roll out the damp-proof course on the concrete, then lay 11 courses, the joints staggered.'], 'walls', ['dpc', 'bond', 'lintel']],
  ['roof', ['Крыша', 'Roof'], ['По верху стен залейте армопояс. Потом скатная крыша снизу вверх: от мауэрлата до листа. Или плита с плоской кровлей.', 'Cast a ring beam on top of the walls. Then a pitched roof from the wall plate up to the sheets. Or a slab with a flat roof.'], 'roofG', ['belt']],
  ['open', ['Окна и дверь', 'Windows and door'], ['Одна дверь и не меньше трёх окон.', 'One door and at least three windows.'], 'winG', []],
];
const RULES = {
  compact: [['Подушка уплотнена', 'The bed is compacted'], ['Рыхлая подушка просядет, по стенам пойдут трещины', 'A loose bed settles, and the walls crack']],
  rebar: [['Каркас в бетоне', 'Rebar in the concrete'], ['Плита без арматуры лопнет при первой осадке', 'A slab without rebar cracks as soon as it settles']],
  dpc: [['Гидроизоляция под стеной', 'Damp-proof course under the walls'], ['Без неё стена тянет воду из бетона: сырость и плесень внизу', 'Without it the wall draws water from the concrete: damp and mould']],
  bond: [['Швы вразбежку', 'Joints staggered'], ['Шов над швом — готовая трещина', 'A joint over a joint is a crack waiting']],
  lintel: [['Перемычки над проёмами', 'Lintels over the openings'], ['Блоки над окном ничем не держатся', 'Nothing holds the blocks over the window']],
  belt: [['Армопояс под крышей', 'Ring beam under the roof'], ['Крыша распирает стены, а стянуть их нечем', 'The roof pushes the walls apart and nothing ties them']],
};

const readBest = () => { try { return JSON.parse(localStorage.getItem('tc-levels') || '{}'); } catch { return {}; } };
const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const star = (on) => `<svg class="lv-star${on ? ' on' : ''}" viewBox="0 0 24 24"><path d="M12 3l2.7 5.8 6.3.8-4.6 4.4 1.2 6.3L12 17.2 6.4 20.3l1.2-6.3L3 9.6l6.3-.8z"/></svg>`;

export class Levels {
  constructor(app) { this.app = app; this.st = null; this.open = false; this._t = 0; }
  get def() { return LEVELS.find((l) => l.id === slot()) || null; }
  get rec() { return this.app.objects.all('level')[0] || null; }
  get on() { return !!this.def && !!this.rec; }
  // (the money, another project, a bare plot — not in the middle of a level: said so, and nothing is lost)
  refuse(what) {
    if (!this.def) return false;
    this.app.ui.toast({ budget: L('Бюджет уровня не меняется. Без денег — в «Свободной стройке»', 'The level\'s budget is fixed. Without money — in free building'), import: L('Проект откройте в «Свободной стройке»: здесь идёт уровень', 'Open the project in free building: a level is going on here') }[what]); return true;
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
    if (menu && !document.getElementById('open-levels')) { const b = h(`<div class="buttons lv-open"><button id="open-levels" data-notr>🏠 ${L('Уровни и свободная стройка', 'Levels and free building')}</button></div>`); menu.after(b); b.firstElementChild.onclick = () => { document.getElementById('menu').hidden = true; this.choose(); }; }
    if (this.def && !this.rec) this._forSale(); else this.refresh(true);
    // (the first start since there are levels: what the game offers, once; not under the tests)
    let seen = true; try { seen = !!localStorage.getItem('tc-levels-seen'); } catch { /* private mode */ }
    if (!seen && !this.def && !navigator.webdriver && !this.app.filmMode) setTimeout(() => this.choose(), 900);
  }

  // ---- the plot for sale: seen from above, a board at its front ------------------------------------
  _forSale() {
    const app = this.app, d = this.def, rig = app.rig;
    this.card.hidden = true;
    this.sign = signMesh(d); this.sign.position.set(4.6 * M, TRAY.soil, -(TRAY.innerZ / 2) + 1.4 * M); app.scene.add(this.sign);
    // (the sheet covers the lower half of the screen: the board and the plot above it)
    rig.setState({ target: [2.5 * M, 0.1 - 2.6 * M, -7 * M], yaw: Math.PI - 0.5, pitch: 0.5, dist: 46 * M });
    rig.goal.dist = 21 * M; rig.goal.pitch = 0.33; if (app.shovel) app.shovel.root.visible = false; app.poke?.();
    document.getElementById('ui').classList.add('buying');
    this.buy = h(`<section class="lv-buy" data-notr><b>${L(...d.name)}</b><p>${L(...d.what)}.</p>
      <div class="lv-sum"><span>${L('У вас', 'You have')}</span><b>${usd(d.money)}</b><span>${L('Участок 35 × 27 м', 'Plot, 35 × 27 m')}</span><b>−${usd(d.lot)}</b><span>${L('Останется на дом', 'Left for the house')}</span><b class="lv-left">${usd(d.money - d.lot)}</b></div>
      <button class="lv-main">${L(`Купить участок за ${usd(d.lot)}`, `Buy the plot for ${usd(d.lot)}`)}</button><button class="lv-ghost">${L('К выбору уровня', 'Back to the levels')}</button></section>`);
    document.body.append(this.buy);
    this.buy.querySelector('.lv-main').onclick = () => this._buy(); this.buy.querySelector('.lv-ghost').onclick = () => this.choose();
  }
  _buy() {
    const app = this.app, d = this.def; if (this.rec) return;
    app.objects.add({ type: 'level', id: undefined, level: d.id, t: app.clock }); app.objects.add({ type: 'budget', money: d.money - d.lot, start: d.money - d.lot });
    this.buy?.remove(); this.buy = null; document.getElementById('ui').classList.remove('buying');
    if (this.sign) { app.scene.remove(this.sign); this.sign.traverse((o) => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); }); this.sign = null; }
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
  stars() { const s = this.st, all = STAGES.every(([k]) => s[k].ok); return [all, all && !Object.values(s.q).includes(false), all && this.app.budget.money >= 0]; }
  show(on) { this.open = on; this._draw(); }
  _draw() {
    const n = this.next, all = n === STAGES.length, s = this.st; if (!s) return;
    const bad = Object.values(s.q).filter((v) => v === false).length;
    this.card.innerHTML = all ? `<b>${L('Дом готов', 'The house is ready')}</b><small>${L('Сдать дом', 'Hand it over')}</small>` : `<b>${n + 1}. ${L(...STAGES[n][1])}</b><small>${n + 1} ${L('из', 'of')} ${STAGES.length}${bad ? ` · ${L('ошибок', 'mistakes')}: ${bad}` : ''}</small><i style="width:${Math.round(100 * s[STAGES[n][0]].k)}%"></i>`;
    this.card.classList.toggle('ready', all); this.card.setAttribute('aria-expanded', this.open);
    this.panel.hidden = !this.open; if (!this.open) return;
    const row = ([k, name, what, group, rules], i) => {
      const q = s[k], cur = i === n;
      return `<li class="${q.ok ? 'done' : cur ? 'cur' : ''}"><div class="lv-st"><span class="lv-tick">${q.ok ? '✓' : i + 1}</span><b>${L(...name)}</b>${!q.ok && q.k > 0.02 ? `<em>${Math.round(q.k * 100)} %</em>` : ''}</div>${cur ? `<p>${L(...what)}</p>` : ''}
        ${rules.filter((r) => cur || s.q[r] != null).map((r) => `<div class="lv-rule ${s.q[r] === true ? 'ok' : s.q[r] === false ? 'bad' : ''}">${L(...RULES[r][0])}${s.q[r] === false ? `<small>${L(...RULES[r][1])}</small>` : ''}</div>`).join('')}
        ${cur ? `<button class="lv-go" data-go="${group}">${L('Открыть инструмент', 'Open the tool')}</button>` : ''}</li>`; };
    this.panel.innerHTML = `<div class="lv-head"><b>${L(...this.def.what)}</b><button class="icon" aria-label="${L('Закрыть', 'Close')}">✕</button></div>
      <ol>${STAGES.map(row).join('')}</ol>
      <div class="lv-foot">${this.stars().map((on, i) => `<span>${star(on)}${[L('дом сдан', 'house built'), L('без ошибок', 'no mistakes'), L('в бюджете', 'in budget')][i]}</span>`).join('')}</div>
      ${all ? `<button class="lv-main">${L('Сдать дом', 'Hand the house over')}</button>` : ''}`;
    this.panel.querySelector('.icon').onclick = () => this.show(false);
    this.panel.querySelector('.lv-go')?.addEventListener('click', (e) => { const g = e.currentTarget.dataset.go; this.show(false); this.app.ui.openGroup(g); });
    this.panel.querySelector('.lv-main')?.addEventListener('click', () => this.finish());
  }

  // ---- the house handed over ------------------------------------------------------------------------
  finish() {
    this.refresh(true); const st = this.stars(); if (!st[0]) return;
    const n = st.filter(Boolean).length, money = this.app.budget.money, best = readBest(), old = best[this.def.id];
    if (!old || n > old.stars || (n === old.stars && money > old.money)) { best[this.def.id] = { stars: n, money }; try { localStorage.setItem('tc-levels', JSON.stringify(best)); } catch { /* private mode */ } }
    const bad = Object.entries(this.st.q).filter(([, v]) => v === false);
    this.show(false); this.app.sfx?.play?.('till');
    const box = this._sheet(`<h2>${L('Дом сдан', 'House handed over')}</h2><div class="lv-stars">${st.map(star).join('')}</div>
      <p>${money >= 0 ? L(`Осталось ${usd(money)}.`, `${usd(money)} left.`) : L(`Перерасход ${usd(-money)}.`, `${usd(-money)} over the budget.`)}</p>
      ${bad.length ? `<div class="lv-bad"><b>${L('Что сделано неправильно', 'What was done wrong')}</b>${bad.map(([k]) => `<p><b>${L(...RULES[k][0])}</b>: ${L('нет', 'missing')}. ${L(...RULES[k][1])}.</p>`).join('')}</div>` : `<p>${L('Ошибок стройки нет.', 'No building mistakes.')}</p>`}
      <button class="lv-main" data-a="on">${L('Достраивать дальше', 'Keep building')}</button><button class="lv-ghost" data-a="list">${L('К выбору уровня', 'To the levels')}</button>`);
    box.querySelector('[data-a=on]').onclick = () => box.remove(); box.querySelector('[data-a=list]').onclick = () => { box.remove(); this.choose(); };
  }

  // ---- the choice: the levels, the free building -----------------------------------------------------
  _sheet(html) { document.querySelector('.lv-screen')?.remove(); const b = h(`<div class="lv-screen" data-notr role="dialog"><div class="lv-in">${html}</div></div>`); document.body.append(b); return b; }
  choose() {
    try { localStorage.setItem('tc-levels-seen', '1'); } catch { /* private mode */ }
    const best = readBest(), cur = slot(), started = (() => { try { return JSON.parse(localStorage.getItem('tc-levels-started') || '[]'); } catch { return []; } })();
    const box = this._sheet(`<div class="lv-head"><h2>${L('Где строим?', 'Where do we build?')}</h2><button class="icon" aria-label="${L('Закрыть', 'Close')}">✕</button></div>
      ${LEVELS.map((d) => `<article class="lv-card${d.soon ? ' soon' : ''}"><img src="assets/levels/${d.img}.jpg" alt=""><div><b>${L(...d.name)}</b><p>${L(...d.what)}</p>
        ${d.soon ? `<p class="lv-dim">${L('Участок', 'Plot')} ${usd(d.lot)} · ${L('появится позже', 'coming later')}</p>` : `<p class="lv-dim">${L('Участок', 'Plot')} ${usd(d.lot)} · ${L('на дом', 'for the house')} ${usd(d.money - d.lot)}</p><div class="lv-stars small">${[0, 1, 2].map((i) => star((best[d.id]?.stars || 0) > i)).join('')}</div>
        <button class="lv-main" data-go="${d.id}">${cur === d.id ? L('Продолжить', 'Continue') : started.includes(d.id) ? L('Продолжить', 'Continue') : L('Начать', 'Start')}</button>${started.includes(d.id) ? `<button class="lv-ghost" data-again="${d.id}">${L('Начать заново', 'Start over')}</button>` : ''}`}</div></article>`).join('')}
      <button class="lv-free" data-go=""><b>${L('Свободная стройка', 'Free building')}</b><span>${cur ? L('Ваш проект, без заданий', 'Your own project, no tasks') : L('Вы сейчас здесь', 'You are here')}</span></button>`);
    box.querySelector('.icon').onclick = () => box.remove();
    for (const b of box.querySelectorAll('[data-go]')) b.onclick = () => (b.dataset.go === cur ? box.remove() : this.goTo(b.dataset.go));
    for (const b of box.querySelectorAll('[data-again]')) b.onclick = () => { if (b.dataset.sure) this.goTo(b.dataset.again, true); else { b.dataset.sure = 1; b.textContent = L('Стереть этот дом и начать заново?', 'Erase this house and start over?'); b.classList.add('warn'); } };
  }
  // (to another plot: this one saved, the game opened anew on the other — its whole state fresh, the phone's memory too)
  async goTo(id, over = false) {
    const app = this.app; if (this._going) return; this._going = true;
    try {
      if (!(over && slot() === id)) await app.saveNow(true);
      app.ready = false;   // (nothing written from here on: the slot is changing)
      if (id) { const L0 = JSON.parse(localStorage.getItem('tc-levels-started') || '[]'); if (!L0.includes(id)) localStorage.setItem('tc-levels-started', JSON.stringify([...L0, id])); }
      if (over) await clearSlot(id);
      chooseSlot(id); location.reload();
    } catch (e) { console.warn(e); this._going = false; app.ready = true; app.ui.toast(L('Не удалось сохранить проект — остаёмся здесь', 'Could not save the project — staying here')); }
  }
}

// the board on the plot: two posts, a plywood sheet, the price — to be read from the street and from the plot
function signMesh(d) {
  const g = new THREE.Group(), c = document.createElement('canvas'); c.width = 768; c.height = 512; const q = c.getContext('2d');
  q.fillStyle = '#f4efe4'; q.fillRect(0, 0, 768, 512); q.fillStyle = '#b5341f'; q.fillRect(0, 0, 768, 150); q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillStyle = '#fff'; q.font = '700 84px system-ui, sans-serif'; q.fillText(L('ПРОДАЁТСЯ', 'FOR SALE'), 384, 80);
  q.fillStyle = '#23211d'; q.font = '700 128px system-ui, sans-serif'; q.fillText(usd(d.lot), 384, 270); q.font = '500 58px system-ui, sans-serif'; q.fillText(L('участок 35 × 27 м', 'plot 35 × 27 m'), 384, 410);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const wood = new THREE.MeshStandardMaterial({ color: 0x9a7a52, roughness: 0.9 }), face = new THREE.MeshStandardMaterial({ map: t, roughness: 0.7 });
  const add = (geo, m, x, y, z, ry = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x * M, y * M, z * M); o.rotation.y = ry; o.castShadow = o.receiveShadow = true; g.add(o); };
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.09 * M, 2.5 * M, 0.09 * M), wood, s * 1.05, 1.25, 0);
  add(new THREE.BoxGeometry(2.4 * M, 1.6 * M, 0.02 * M), wood, 0, 1.75, 0); add(new THREE.PlaneGeometry(2.36 * M, 1.56 * M), face, 0, 1.75, 0.012); add(new THREE.PlaneGeometry(2.36 * M, 1.56 * M), face, 0, 1.75, -0.012, Math.PI);
  g.name = 'for-sale'; return g;
}
