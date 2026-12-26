import { FASCIA_COLOURS } from '../world/railing.js';
import { digPit, bedPit } from '../tools/pitJob.js';
import { BUILD, MODEL_SCALE, MATERIALS, DELIVERY, PUMP, CONCRETE } from '../config.js';
import { bbox, contains } from '../world/outlines.js';
import { PANOS } from '../world/backdrop.js';
import { DAY_LENGTHS, WEATHER } from '../world/sky.js';
import { showTouches } from './touches.js';
import { ROOF_LAYERS, MEM_COLOURS, COP_COLOURS } from '../world/roof.js';
import { WIN_COLOURS } from '../world/windows.js';
import { POOL_LAYERS, MOSAICS, COPES, DECKS, DECK_WIDTHS } from '../world/pool.js';
import { PATH_LAYERS2, PAVERS, PAVE_COLS, filletLine } from '../world/garden.js';
import { LAWN_HOW } from '../world/lawn.js';
import { FENCE_KINDS, FENCE_COLS, GATES } from '../world/fence.js';
import { PLANTS } from '../world/plants.js';
import { CATS } from '../world/disaster.js';
import { MISTAKES } from '../world/mistakes.js';
import { PORCH_LAYERS, PORCH_TILES, CANOPIES } from '../world/porch.js';
import { FLIGHTS, FLIGHT_TEMPS } from '../world/facadeLights.js';
import { COURSES, COL_TYPES, courseH, minCourses } from '../world/columns.js';
import { STAGES as SP_STAGES } from '../tools/screwPileTool.js';
import { SILL_STAGES } from '../tools/sillTool.js';
import { LOG_STAGES } from '../tools/logTool.js';
import { COL_TABS, DIRS, TYPE_NAMES } from '../tools/columnTool.js';
import { STAIR_TABS } from '../tools/stairTool.js';
import { STAIR_MODELS } from '../world/stairModels.js';
import { LAWN_LAYERS2 } from '../tools/lawnTool.js';
import { F2_TABS } from '../tools/fenceTool.js';
import { RAIL_SECS } from '../world/fence2.js';
import { PALLETS } from '../core/budget.js';
import { BLIND_LAYERS, BLIND_WIDTHS, BLIND_FIN, TILE_COLOURS } from '../world/blind.js';
import { LAYERS as FAC_LAYERS, VLAYERS as FAC_VLAYERS, PLASTER_COLOURS, PLASTER_KINDS, PANEL_TYPES, VENT } from '../world/facade.js';
import { RWIN_TYPES } from '../world/roofWindows.js';
import { ROOF_TYPES, PITCHES, PITCH_RANGE, COVERS, COVER_COLOURS, STAGES as PROOF_STAGES, RWIN, RWIN_COLOURS, GUTTERS, GUTTER_COLOURS } from '../world/pitched.js';
import { LANG } from '../i18n/i18n.js';
import { PROPS } from '../world/siteProps.js';
import { FACING } from '../world/walls.js';

const $ = (id) => document.getElementById(id);
const real = (mmModel) => mmModel * MODEL_SCALE / 10; // model mm → real cm

// The menu: groups by stage of the work → their tools → the tool's modes.
// (the tool buttons themselves are in index.html, #toolrow, with data-group)
const GROUPS = [
  { id: 'camera', label: 'Камера', icon: 'camera' },
  { id: 'mark', label: 'Разметка', icon: 'mark' },
  { id: 'earth', label: 'Земля', icon: 'shovel' },
  { id: 'materials', label: 'Материалы', icon: 'sand' },
  { id: 'found', label: 'Фундамент', icon: 'form' },
  { id: 'concrete', label: 'Бетон', icon: 'hose' },
  { id: 'walls', label: 'Стены', icon: 'wall' },
  // (of the walls' tool, but on the top row of their own: straight to their chips; kinds: the
  // work under it, the first the one it opens on)
  { id: 'winG', label: 'Окна и двери', svg: '<svg viewBox="0 0 24 24"><rect x="5" y="3" width="14" height="17"/><path d="M12 3v17M5 11h14"/><path d="M3 21h18"/></svg>', virt: { kinds: ['window', 'door', 'rail'], path: ['win'] } },
  { id: 'roofG', label: 'Кровля', svg: '<svg viewBox="0 0 24 24"><path d="M2 12L12 4l10 8"/><path d="M5 10v10h14V10"/><rect x="13" y="8" width="3" height="3"/></svg>', virt: { kinds: ['proof', 'roof', 'rwin'], path: ['roofs'] } },
  { id: 'facadeG', label: 'Фасад', svg: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16"/><path d="M4 9h16M4 14h16M9 4v5M15 9v5M9 14v6"/><path d="M2 20h20"/></svg>', virt: { kinds: ['facade', 'fascia'], path: ['facade'] } },
  { id: 'blindG', label: 'Отмостка', svg: '<svg viewBox="0 0 24 24"><rect x="7" y="3" width="10" height="13"/><path d="M2 16h20l-2 4H4z"/><path d="M7 18h.01M12 18h.01M17 18h.01"/></svg>', virt: { kinds: ['blind'], path: ['blind'] } },
  { id: 'poolG', label: 'Бассейн', svg: '<svg viewBox="0 0 24 24"><path d="M3 7h18v10H3z"/><path d="M5 12c1.5-1.2 3-1.2 4.5 0s3 1.2 4.5 0 3-1.2 4.5 0"/><path d="M7 4v6M11 4v6M7 6h4"/></svg>', virt: { kinds: ['pool'], path: ['pool'] } },
  { id: 'extG', label: 'Экстерьер', svg: '<svg viewBox="0 0 24 24"><path d="M4 21V9l8-5 8 5v12"/><rect x="9.5" y="13" width="5" height="8"/><path d="M7 12h10"/><path d="M6 21h12M5 19h14"/></svg>', virt: { kinds: ['ext'], path: ['ext'] } },
  { id: 'fenceG', label: 'Забор', svg: '<svg viewBox="0 0 24 24"><path d="M5 21V7l2-3 2 3v14M15 21V7l2-3 2 3v14"/><path d="M3 10h18M3 16h18"/><path d="M2 21h20"/></svg>', virt: { kinds: ['fence'], path: ['fence'] } },
  { id: 'landG', label: 'Благоустройство', svg: '<svg viewBox="0 0 24 24"><path d="M9 21l2-9h2l2 9"/><path d="M10.4 15h3.2M9.6 18.5h4.8"/><circle cx="18" cy="7" r="3"/><path d="M18 10v5"/><path d="M3 9c1.5-3 4.5-3 6 0-1.5 1.5-4.5 1.5-6 0zM6 10v5"/><path d="M2 21h20"/></svg>', virt: { kinds: ['land'], path: ['land'] } },
  { id: 'propG', label: 'Площадка', svg: '<svg viewBox="0 0 24 24"><rect x="2" y="9" width="10" height="8"/><path d="M4 12h3M2 17h20"/><path d="M15 17l2-7 2 7"/><path d="M15.6 14h2.8"/></svg>', virt: { kinds: ['siteprop'], path: ['siteprop'] } },
  { id: 'machines', label: 'Техника', icon: 'machine' },
  { id: 'disaster', label: 'Катаклизмы', icon: 'disaster' },
];
// the quiet mode's tiles: an icon each that says what the tab is at a glance (the owner, 2026-11-28: «некоторые иконки совсем
// не понятно выглядят — продумай, чтобы по иконке было всё понятно»): the thing itself, drawn as it stands on site
const V = (b) => `<svg viewBox="0 0 24 24">${b}</svg>`;
const FAN_ICONS = {
  camera: V('<path d="M3 8h4l1.6-2.5h6.8L17 8h4v11H3z"/><circle cx="12" cy="13.3" r="3.6"/>'),
  mark: V('<path d="M2 21h20"/><path d="M5 21V9M19 21V9M5 9l1.6 1.2L5 11.4M19 9l1.6 1.2L19 11.4"/><path d="M5 12.5h14" stroke-dasharray="1.6 1.8"/><path d="M4 21l1-2 1 2M18 21l1-2 1 2"/>'),
  earth: V('<path d="M2 21c3-5 7-6 10-6s7 1 10 6z"/><path d="M15.5 3l-2.8 9.5"/><path d="M14.4 2.4l2.4.7"/><path d="M11.2 11.6l3 .9-1.4 4.2c-1.1.4-2.2.1-2.9-.8z"/>'),
  materials: V('<path d="M2 20c2.2-6.5 5.5-10 10-10s7.8 3.5 10 10z"/><path d="M8 16h.01M11.5 14h.01M15 16.5h.01M12 18h.01M17.5 18.5h.01M6 18.5h.01"/><path d="M2 20h20"/>'),
  found: V('<path d="M7 4v9M17 4v9M7 7h10"/><rect x="3" y="13" width="18" height="6"/><path d="M6 16h.01M10 16h.01M14 16h.01M18 16h.01"/><path d="M1 13h2M21 13h2"/>'),
  concrete: V('<path d="M5 6.5l12-2.5 3 8.5-12 3z"/><path d="M5 6.5c-1.6 1.4-1.2 6.6 3 8.5"/><path d="M9 15l-2.5 6M14 13.6L16.5 21M5.5 21h12"/><path d="M19.5 4.4l2-1.4"/>'),
  walls: V('<rect x="3" y="4" width="18" height="16"/><path d="M3 9.3h18M3 14.7h18M9 4v5.3M15 4v5.3M6 9.3v5.4M12 9.3v5.4M18 9.3v5.4M9 14.7V20M15 14.7V20"/>'),
  dpc: V('<path d="M2 19h20"/><rect x="2" y="14" width="20" height="5"/><path d="M2 12h13"/><circle cx="18" cy="11" r="3"/><circle cx="18" cy="11" r=".9"/>'),
  winG: V('<rect x="5" y="3" width="14" height="17"/><path d="M12 3v17M5 11h14"/><path d="M3 21h18"/>'),
  roofG: V('<path d="M1.5 13L12 4l10.5 9"/><path d="M4 11v9h16v-9"/><path d="M6 9.4h12M8.4 7.4h7.2"/><rect x="15" y="4.5" width="2.6" height="3.4"/>'),
  facadeG: V('<path d="M3 21V5h11"/><rect x="7" y="5" width="14" height="16"/><path d="M7 10.3h14M7 15.6h14M14 5v16"/>'),
  blindG: V('<rect x="8" y="3" width="8" height="12"/><path d="M1.5 19L8 15h8l6.5 4z"/><path d="M1.5 19h21"/><path d="M4 21l1.5-1M19 20l1.5 1"/>'),
  poolG: V('<path d="M3 9h18v11H3z"/><path d="M3 14c1.5-1.2 3-1.2 4.5 0s3 1.2 4.5 0 3-1.2 4.5 0 3 1.2 4.5 0"/><path d="M15 3v8M19 3v8M15 5.5h4M15 8h4"/>'),
  extG: V('<path d="M3 21V4h13v17"/><rect x="6.5" y="12" width="5" height="9"/><path d="M4.8 10.8h8.4L12 9.4H6z"/><path d="M19.5 7v3M18 11.5h3l-.6 2h-1.8z"/><path d="M17.3 15.6l-.9 1M21.7 15.6l.9 1M19.5 16v1.4"/>'),
  fenceG: V('<path d="M5 21V7l2-3 2 3v14M15 21V7l2-3 2 3v14"/><path d="M3 10h18M3 16h18"/><path d="M2 21h20"/>'),
  landG: V('<circle cx="7" cy="7.5" r="4.5"/><path d="M7 12v9"/><path d="M13 21l2.5-11h3L21 21z"/><path d="M14.3 15.5h5.4M13.6 18.5h6.8M17 10v11"/><path d="M2 21h20"/>'),
  propG: V('<rect x="1.5" y="8" width="11" height="9"/><rect x="4" y="10.5" width="3.5" height="3"/><path d="M1.5 17v3M12.5 17v3"/><path d="M15.5 20L18 7l2.5 13"/><path d="M16.4 15.5h3.2M17.1 11.5h1.8M14 20h8"/>'),
  machines: V('<rect x="2" y="16" width="12" height="4.5" rx="2.25"/><path d="M4 16v-5h6.5v5"/><path d="M6 11V8h3.5l1 3"/><path d="M10.5 12.5L16 5l4.5 4.5"/><path d="M20.5 9.5l1 3.5-3.4.6z"/>'),
  disaster: V('<path d="M3 21V11l7-6 7 6v10z"/><path d="M8 21l1.2-4-1.6-2.6 2-3"/><path d="M19.5 2l-3.2 5.5h3l-3.2 5.5"/>'),
};
const m3 = (v) => `${String(v).replace('.', ',')} м³`;

const HINTS = {
  camera: 'Один палец — облёт и наклон. Два пальца — двигать участок, щипок — масштаб, поворот. Двойной тап — фокус.',
  shovel: 'Проведите пальцем по земле — лопата срежет слой грунта',
  rake: 'Ведите пальцем по кучке — грабли срежут верх и растащат грунт ровным слоем. Тяните к себе несколько раз',
  loaded: 'Коснитесь места для отвала и отпустите — грунт высыплется',
  deliver: (name, v) => `Коснитесь места на участке — самосвал высыплет кучу: ${name.toLowerCase()} ${m3(v)}. Потом лопатой в котлован и граблями разровнять`,
  hose: 'Держите палец — из шланга идёт бетон. Ведите по опалубке, начиная с дальнего угла (в колонну — держите над её опалубкой). Подача — вверху',
  pail: 'Ведро бетона 24 л — для U-блоков и колонн: держите палец над лотком или опалубкой, ведро наклонится и бетон потечёт. Ведите вдоль ряда. Каждое нажатие — новое ведро',
  screed: 'Тяните правило по бетону — оно идёт по верху опалубки, лишнее сдвигается вперёд',
  vibro: 'Держите палец в бетоне — вибратор осаживает его, бетон растекается ровно вокруг',
  wall: {
    line: 'Необязательно (стену начинает и первый блок на краю фундамента). Проведите ось стены — от угла до угла (зелёная полоса — будущая стена). Концы прилипают к другим стенам — угол с перевязкой',
    opening: 'Проведите вдоль стены от края до края проёма — разметится окно (низ 900, верх 2100 мм) или дверь (до 2100 мм). Кладка обойдёт его, сверху ляжет перемычка. По фанере опалубки перекрытия — прямоугольник проёма в плите (под лестницу)',
    lay: 'Тяните блок или кирпич из лотка: к кладке — встанет впритык в ряд, на кладку — сверху, на плиту — у края. Направление — как у последнего уложенного, «↻ Повернуть» — на 90° (для угла). Зелёный — встанет, красный — некуда',
    delete: 'Коснитесь блока или кирпича, чтобы снять (только верхний), оранжевой рамки — убрать проём, пустой линии — убрать стену',
  },
  bitumen: 'Ведите кистью по бетону, кладке, перемычкам, поясам и перекрытиям — первый проход тонкий (фактура видна), каждый следующий по тому же месту — слой толще, до сплошного чёрного',
  plate: 'Ведите виброплиту по засыпке — грунт, песок, щебень уплотняются и оседают. Пройдите 3–4 раза',
  breaker: 'Лом: держите палец на застывшем наплыве бетона (у фундамента, у опалубок) и ведите — корка откалывается и уходит в мусор; фундамент и плиты (толще 10 см) не трогает',
  trowel: `Ведите кельмой по свежему бетону — поверхность станет гладкой (пока бетон не схватился, ~${Math.round(0.75 * CONCRETE.cure)} с)`,
  bucket: (name) => `Держите палец — из тачки высыпается ${name.toLowerCase()} (100 л за 3 с). Ведите туда, где нужно подсыпать`,
  mark: {
    edit: 'Тяните круглые метки, чтобы менять контур. Тап по контуру — выбрать.',
    rect: 'Проведите от угла до угла — появится контур котлована',
    trench: 'Ведите пальцем первую часть траншеи, затем тапайте следующие точки; тап у начала — замкнуть, у конца другой — соединить → «Готово»',
  },
  form: {
    outline: 'Коснитесь контура — доски встанут по всему периметру, колья снаружи',
    board: 'Проведите линию — встанет ряд досок с кольями',
    strip: 'Коснитесь контура или доски — опалубка снимется и ляжет штабелем рядом (когда бетон схватится)',
    delete: 'Коснитесь доски или кола, чтобы убрать ряд',
  },
  rebar: {
    cage: 'Коснитесь контура — разложится каркас (2 сетки или каркас ленты с хомутами)',
    bar: 'Проведите линию — уложится пруток (липнет к осям)',
    mesh: 'Проведите прямоугольник — ляжет кладочная сетка 100×100',
    delete: 'Коснитесь стержня, сетки или стульчика, чтобы убрать',
  },
  haul: 'Коснитесь кучи: самосвал встанет у края участка, погрузчик наберёт ковш и ссыплет в кузов — так, пока куча не уйдёт до проектной отметки. Полный самосвал уезжает и возвращается пустым',
  area: 'Погрузчик в самосвал: растяните пальцем шнур — область. В ней погрузчик сам срежет кучи и бугры, засыплет ямы, лишнее погрузит в самосвал; полный самосвал уезжает на полигон и возвращается пустым',
  machine: 'Погрузчик: ведите пальцем по участку — он подъедет, опустит ковш и пройдёт по линии, срезая бугры и засыпая ямы по проектной отметке (уровень большей части участка, с уклоном от дома). Дом, отмостку и бетон не трогает',
};

// the machine's buttons, as they stand now (the game's column — and a film's copy of it reads the same: d.machine): key, label (Russian; the
// films read them through trEn), what a tap does
export function machineButtons(mt) {
  const out = [];
  // (the excavator: digging or driving on its tracks — the left stick does one or the other)
  if (mt.drv === 'excavator') out.push({ key: 'mode', label: mt.excMode === 'drive' ? 'Копание' : 'Ход', go: () => mt.setExcMode(mt.excMode === 'drive' ? 'dig' : 'drive') });
  // (the view: the cab → the roof → behind, round and round; the button says the next one)
  const next = { cab: 'roof', roof: 'back', back: 'cab' }[mt.view] || 'cab';
  out.push({ key: 'view', label: { cab: 'Из кабины', roof: 'С крыши', back: 'Вид сзади' }[next], go: () => mt.setView(next) });
  out.push({ key: 'exit', label: 'Выйти', go: () => mt.exit() });
  return out;
}

export class UI {
  constructor(app) {
    this.app = app;
    this.statT = 0;
    $('build').textContent = `BUILD ${BUILD}`;
    document.querySelectorAll('[data-tool]').forEach((b) => b.addEventListener('click', () => {
      app.sfx?.play?.('tap', { vol: 0.35 });
      app.setTool(b.dataset.tool);
      this.navPath = []; this.navLevel = this.chips().length ? 'chips' : 'tools';
      if (this.fanOpen && !this.chips().length) this.fan(false);   // quiet mode: done choosing
      this.refresh();
    }));
    // one row at a time at the bottom: the groups → a group's tools → a tool's modes (and
    // deeper: the material → its layer → its colour), «‹» goes back up
    this.navPath = []; this.navLevel = 'groups';
    const back = document.createElement('button');
    back.className = 'tool nav-back'; back.innerHTML = '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg><span>Назад</span>';
    back.addEventListener('click', () => { app.sfx?.play?.('tap', { vol: 0.3 }); this.navBack(); });
    $('toolrow').prepend(back);
    this.lastTool = {};
    // (the camera: its button on the top bar, by the menu)
    this.groups = GROUPS.filter((g) => g.id !== 'camera' && (g.virt || this.groupTools(g.id).length));
    for (const g of this.groups) {
      const b = document.createElement('button');
      b.className = 'tool';
      b.dataset.gid = g.id;
      b.innerHTML = this.groupSvg(g) + `<span>${g.label}</span>`;
      b.addEventListener('click', () => { app.sfx?.play?.('tap', { vol: 0.35 }); this.openGroup(g.id); });
      $('groups').appendChild(b);
    }
    $('btn-cam').addEventListener('click', () => this.openGroup('camera'));
    // «Готово»: the house lived in (the rooms behind the windows furnished) — a button of its own at
    // the end of the row; on again: its own row (another interior, off)
    const rb = document.createElement('button');
    rb.className = 'tool'; rb.id = 'btn-ready';
    rb.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 3l1.8 4.6L18.5 9l-4.7 1.6L12 15l-1.8-4.4L5.5 9l4.7-1.4z"/><path d="M18 15l.8 2 2 .8-2 .7-.8 2-.8-2-2-.7 2-.8zM5 15.5l.6 1.4 1.4.6-1.4.6L5 19.5l-.6-1.4L3 17.5l1.4-.6z"/></svg><span>Готово</span>';
    rb.addEventListener('click', () => {
      if (!app.objects.all('interior').length) { app.wallTool.ext.ready(); this.refresh(); return; }
      this.readyRow = true; this.navLevel = 'chips'; this.navPath = []; this.refresh();
    });
    $('groups').appendChild(rb);
    $('btn-undo').addEventListener('click', () => { app.sfx?.play?.('tap', { vol: 0.35 }); app.undo(); });
    $('btn-redo').addEventListener('click', () => { app.sfx?.play?.('tap', { vol: 0.35 }); app.redo(); });
    $('btn-level').addEventListener('click', () => { app.settings.level = !app.settings.level; app.applySettings(); });
    $('btn-menu').addEventListener('click', () => this.openMenu(true));
    // the numbers in the corner: shown / hidden by the small button over them (remembered)
    const st = $('stats'), sb = $('btn-stats');
    const showStats = (on) => { st.classList.toggle('collapsed', !on); sb.classList.toggle('off', !on); try { localStorage.setItem('tc-stats', on ? '1' : '0'); } catch { /* private mode */ } };
    let statsOn = true; try { statsOn = localStorage.getItem('tc-stats') !== '0'; } catch { /* private mode */ }
    showStats(statsOn);
    sb.addEventListener('click', () => showStats(st.classList.contains('collapsed')));
    // the hints at the bottom: shown / hidden by the button beside it (remembered)
    const hb = $('btn-hints'), ui = $('ui');
    const showHints = (on) => { ui.classList.toggle('no-hints', !on); hb.classList.toggle('off', !on); try { localStorage.setItem('tc-hints', on ? '1' : '0'); } catch { /* private mode */ } };
    let hintsOn = true; try { hintsOn = localStorage.getItem('tc-hints') !== '0'; } catch { /* private mode */ }
    showHints(hintsOn);
    hb.addEventListener('click', () => showHints(ui.classList.contains('no-hints')));
    $('menu-close').addEventListener('click', () => this.openMenu(false));
    // (the «Разрез» scene: a page of its own — the owner films its two takes; the site saved first, left alone)
    $('act-razrez')?.addEventListener('click', async () => { await app.saveNow(true); location.href = location.pathname.replace(/[^/]*$/, '') + 'razrez.html'; });
    $('act-film-exc')?.addEventListener('click', async () => { await app.saveNow(true); location.href = location.pathname + '?film=exc'; });
    $('act-quiet').addEventListener('click', () => { this.setQuiet(true); this.openMenu(false); });
    for (const b of document.querySelectorAll('#budget-row button')) b.addEventListener('click', () => { const v = +b.dataset.b; if (v) app.budget.start(v); else app.budget.stop(); this.openMenu(false); this.refresh(); });
    $('act-export').addEventListener('click', () => app.exportProject());
    $('act-export-obj').addEventListener('click', () => app.exportObjects());
    $('act-import').addEventListener('click', () => $('import-file').click());
    $('import-file').addEventListener('change', async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try { await app.importProject(f); this.openMenu(false); } catch (err) { alert('Не удалось открыть проект: ' + err.message); }
      e.target.value = '';
    });
    $('act-new').addEventListener('click', async () => {
      if (confirm('Начать новый участок? Текущая стройка и журнал будут удалены с устройства (сначала можно сделать экспорт).')) {
        await app.newProject(); this.openMenu(false);
      }
    });
    window.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? app.redo() : app.undo(); }
      if (e.key >= '1' && e.key <= String(this.groups.length)) this.openGroup(this.groups[+e.key - 1].id);
      if (e.key.toLowerCase() === 'q') this.setQuiet(!app.settings.quiet);
    });
    this.bindJoystick('joy', 'joy-knob', (x, y) => app.machineTool.joystick('l', x, y));
    this.bindJoystick('joy2', 'joy2-knob', (x, y) => app.machineTool.joystick('r', x, y));
    this.bindSettings();
    showTouches(app);
    this.bindQuiet();
    this.refresh();
  }

  // a virtual joystick for the machines (its own pointer, so the canvas gestures stay free)
  bindJoystick(elId, knobId, cb) {
    const el = $(elId), knob = $(knobId);
    let id = null;
    const set = (e) => {
      const r = el.getBoundingClientRect();
      let x = (e.clientX - (r.left + r.width / 2)) / (r.width / 2), y = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
      const l = Math.hypot(x, y);
      if (l > 1) { x /= l; y /= l; }
      knob.style.transform = `translate(${x * 34}px, ${y * 34}px)`;
      // (a small dead zone, then a soft curve for fine control)
      const f = (v) => Math.sign(v) * Math.max(0, Math.abs(v) - 0.12) / 0.88;
      cb(f(x) * Math.abs(f(x)) ** 0.5, f(y));
    };
    el.addEventListener('pointerdown', (e) => { id = e.pointerId; el.setPointerCapture(id); this.app.sfx.unlock?.(); set(e); });
    el.addEventListener('pointermove', (e) => { if (e.pointerId === id) set(e); });
    const end = (e) => { if (e.pointerId !== id) return; id = null; knob.style.transform = ''; cb(0, 0); };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }
  renderMachineControls() {
    const app = this.app, mt = app.machineTool, on = app.tool === 'machine' && mt.driving;
    $('joy').hidden = !on; $('joy2').hidden = !on;
    $('ui').classList.toggle('driving', on);   // (the tools' row away: the bucket is low in the picture)
    const box = $('mbtns');
    box.hidden = !on; box.classList.toggle('up', on);
    if (!on) { this._mKey = null; return; }
    if (this._mKey === mt.drv + mt.view + mt.excMode) return;
    this._mKey = mt.drv + mt.view + mt.excMode;
    box.innerHTML = '';
    for (const q of machineButtons(mt)) { const e = document.createElement('button'); e.textContent = q.label; e.addEventListener('click', () => { q.go(); this.refresh(); }); box.append(e); }
  }

  bindSettings() {
    const s = this.app.settings, app = this.app;
    const bind = (id, key, fmt, parse = Number) => {
      const el = $(id);
      const out = $('o-' + id.split('-')[1]);
      const show = () => { if (out) out.textContent = fmt(s[key]); };
      el.value = s[key];
      show();
      el.addEventListener('input', () => { s[key] = parse(el.value); show(); app.applySettings(); });
    };
    bind('set-bite', 'bite', (v) => `${v} мм (${real(v).toFixed(0)} см в натуре)`);
    bind('set-target', 'target', (v) => `${v} мм (${real(v).toFixed(0)} см)`);
    bind('set-dof', 'dof', (v) => (v < 0.02 ? 'выкл' : `${Math.round(v * 100)}%`));
    bind('set-shovel', 'shovel', () => '', String);
    bind('set-quality', 'quality', () => '', String);
    // the language: the whole page is drawn again in it
    $('set-lang').value = LANG;
    $('set-lang').addEventListener('change', (e) => { s.lang = e.target.value; app.applySettings(); location.reload(); });
    bind('set-backdrop', 'backdrop', () => '', String);
    bind('set-slab', 'slab', (v) => `${v} мм`);
    bind('set-rebarD', 'rebarD', () => '');
    bind('set-rebarStep', 'rebarStep', (v) => `${v} мм`);
    bind('set-cover', 'cover', (v) => `${v} мм`);
    for (const [id, key] of [['set-shake', 'shake'], ['set-sound', 'sound'], ['set-grade', 'stopAtGrade'], ['set-touches', 'touches']]) {
      const el = $(id);
      el.checked = key === 'touches' ? s[key] !== false : !!s[key];
      el.addEventListener('change', () => { s[key] = el.checked; app.applySettings(); });
    }
  }

  // ---- groups → tools ----------------------------------------------------------------------------
  groupTools(gid) { return [...document.querySelectorAll(`#toolrow [data-group="${gid}"]`)].filter((b) => !b.hasAttribute('hidden')); }
  groupOf(tool) { return document.querySelector(`#toolrow [data-tool="${tool}"]`)?.dataset.group; }

  // a group opens on the tool used last in it: its tools (when several), else its modes
  groupSvg(g) { return g.svg || document.querySelector(`[data-tool="${g.icon}"] svg`).outerHTML; }
  // the group on the top row the current work is under (the facade, the windows: their own)
  curGroup() {
    const app = this.app, k = app.settings.wallKind;
    if (app.tool === 'wall' && this.virt) return this.virt.id;   // (its «Удалить» too)
    if (app.tool === 'wall' && app.wallTool.mode === 'lay') { const v = GROUPS.find((g) => g.virt && g.virt.kinds.includes(k)); if (v) return v.id; }
    return this.groupOf(app.tool);
  }
  openGroup(gid) {
    this.readyRow = false;
    const vg = GROUPS.find((g) => g.id === gid && g.virt);
    if (vg) {
      // the walls' tool with this kind, straight to its chips
      const app = this.app;
      app.setTool('wall'); if (app.wallTool.mode !== 'lay') app.wallTool.setMode('lay');
      if (!vg.virt.kinds.includes(app.settings.wallKind)) app.settings.wallKind = vg.virt.kinds[0];
      app.applySettings();
      this._navTool = 'wall'; this.virt = vg;
      this.navPath = [...vg.virt.path]; this.navLevel = 'chips';
      this.refresh();
      return;
    }
    this.virt = null;
    // (back to the walls from the facade / the windows: the masonry again)
    if (gid === 'walls' && GROUPS.some((g) => g.virt?.kinds.includes(this.app.settings.wallKind))) { this.app.settings.wallKind = 'block'; this.app.applySettings(); }
    if (gid === 'walls' && this.app.wallTool && !['lay', 'delete'].includes(this.app.wallTool.mode)) this.app.wallTool.setMode('lay');
    const tools = this.groupTools(gid).filter((b) => b.dataset.tool);
    const last = this.lastTool[gid];
    const pick = tools.find((b) => b.dataset.tool === last) || tools[0];
    if (pick) this.app.setTool(pick.dataset.tool);
    this.navPath = [];
    this.navLevel = this.groupTools(gid).length > 1 ? 'tools' : this.chips().length ? 'chips' : 'groups';
    this.refresh();
  }
  navBack() {
    if (this.readyRow) { this.readyRow = false; this.navLevel = 'groups'; this.navPath = []; this.refresh(); return; }
    if (this.virt && this.navLevel === 'chips' && this.navPath.length <= this.virt.virt.path.length) { this.virt = null; this.navLevel = 'groups'; this.navPath = []; }
    else if (this.navLevel === 'chips' && this.navPath.length) this.navPath.pop();
    else if (this.navLevel === 'chips' && this.groupTools(this.groupOf(this.app.tool)).length > 1) this.navLevel = 'tools';
    else { this.navLevel = 'groups'; this.navPath = []; }
    this.refresh();
  }
  // the chips of the level open now (the tree: a chip with `kids` opens them)
  navNodes() {
    let list = this.chips();
    const crumbs = [], path = [];
    for (const id of this.navPath) {
      const n = list.find((c) => c.id === id && c.kids);
      if (!n) break;
      path.push(id); crumbs.push(n.crumb || n.label); list = typeof n.kids === 'function' ? n.kids() : n.kids;
    }
    this.navPath = path;
    return { list, crumbs };
  }

  renderGroups() {
    const app = this.app, gid = this.groupOf(app.tool);
    if (gid) this.lastTool[gid] = app.tool;
    const cg = this.curGroup();
    for (const b of $('groups').children) b.classList.toggle('active', b.dataset.gid === cg);
    $('btn-ready')?.classList.toggle('active', app.objects.all('interior').length > 0);
    // (the tool changed by itself — a shortcut, the fan: its group, from the top)
    if (this._navTool !== app.tool) { if (this._navTool !== undefined && this.navLevel !== 'groups') { this.navPath = []; this.navLevel = this.groupTools(gid).length > 1 ? 'tools' : this.chips().length ? 'chips' : 'groups'; } this._navTool = app.tool; }
    const lv = this.navLevel;
    for (const b of document.querySelectorAll('#toolrow > [data-group]')) b.classList.toggle('shown', lv === 'tools' && b.dataset.group === gid);
    const ui = $('ui');
    ui.classList.toggle('has-toolrow', lv === 'tools');
    for (const k of ['groups', 'tools', 'chips']) ui.classList.toggle('nav-' + k, lv === k);
  }

  openMenu(open) {
    $('menu').hidden = !open;
    if (open) {
      $('journal-count').textContent = this.app.journal.done.length;
      $('track-len').textContent = Math.round(this.app.recorder.duration);
      // diagnostics for reports from phones: which soil shader runs, GPU errors
      const a = this.app, gl = a.renderer.getContext();
      const which = a.terrain.mesh.material === a.fallbackMat ? 'простой' : a.lightMat && a.terrain.mesh.material === a.lightMat ? 'упрощённый' : 'полный';
      const R = a.renderer, fi = a.frameInfo || {};
      // (in the language of the page, not through the dictionary: its numbers change each time)
      const en = LANG === 'en', which2 = en ? { 'простой': 'plain', 'упрощённый': 'light', 'полный': 'full' }[which] : which, mln = fi.tris != null ? (fi.tris / 1e6).toFixed(2) : '—';
      const el = $('diag'); el.dataset.notr = '';
      el.textContent = (en ? `Diagnostics: ground — ${which2}; GPU — ${gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS)} textures; fps ${a.fps || '—'}; draw calls ${fi.calls ?? '—'}; triangles ${mln} M; shaders ${R.info.programs?.length ?? '—'}; textures ${R.info.memory.textures}; geometries ${R.info.memory.geometries}; resolution ×${R.getPixelRatio().toFixed(2)}`
        : `Диагностика: грунт — ${which2}; GPU — ${gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS)} текстур; кадров/с ${a.fps || '—'}; вызовов ${fi.calls ?? '—'}; треугольников ${mln} млн; шейдеров ${R.info.programs?.length ?? '—'}; текстур ${R.info.memory.textures}; геометрий ${R.info.memory.geometries}; разрешение ×${R.getPixelRatio().toFixed(2)}`) + (a.shaderErrors.length ? (en ? '; error: ' : '; ошибка: ') + a.shaderErrors[0].slice(0, 300) : '');
    }
  }

  // ---- quiet mode: one round button, the tools fan out of it -----------------------------------
  bindQuiet() {
    $('fab').addEventListener('click', () => this.fan(!this.fanOpen));
    $('fan-shade').addEventListener('pointerdown', (e) => { e.preventDefault(); this.fan(false); });
    this.setQuiet(!!this.app.settings.quiet, false);
  }

  buildFan() {
    const app = this.app, box = $('fan-items');
    box.innerHTML = '';
    const acts = [
      { svg: $('btn-undo').innerHTML, label: 'Отменить', fn: () => app.undo(), keep: true, id: 'undo' },
      { svg: '<svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>', label: 'Все панели', fn: () => this.setQuiet(false), id: 'exit' },
    ];
    // (the owner, 2026-11-28: the two arcs «растянуты по всему экрану — нужно компактнее»: the groups as tiles in a grid over the
    // button — 6 across (fewer on a narrow screen), the icon big and its name under it, inside the tile (nothing to lay out round it); undo and «all panels» in a
    // row left of the button)
    const TW = 57, TH = 54, GAP = 2, COLS = Math.max(3, Math.min(6, Math.floor((innerWidth - 18 - 8) / (TW + GAP)))), n = this.groups.length, rows = Math.ceil(n / COLS);   // (6 across; fewer on a narrow screen)
    this.fanItems = []; this._fanW = innerWidth;
    const add = (el, x, y, w, h, item) => { el.style.setProperty('--x', `${x}px`); el.style.setProperty('--y', `${y}px`); el.style.setProperty('--w', `${w}px`); el.style.setProperty('--h', `${h}px`); box.appendChild(el); this.fanItems.push({ el, ...item }); };
    this.groups.forEach((g, k) => {
      const el = document.createElement('button');
      el.className = 'fan-item tile';
      el.innerHTML = (FAN_ICONS[g.id] || FAN_ICONS[g.icon] || this.groupSvg(g)) + `<span>${g.label}</span>`;
      el.addEventListener('click', () => {
        this.openGroup(g.id);
        this.toast(g.label);
        this.fan(false);   // (the grid folds away, the group's tabs stay at the top — the owner, 2026-11-28)
        this.refresh();
      });
      // (centres from the button's centre: the grid's right edge on the button's, its bottom 10 px over it)
      const c = k % COLS, r = Math.floor(k / COLS);
      add(el, 25 - (COLS - c) * (TW + GAP) + GAP + TW / 2, -25 - 10 - (rows - r) * (TH + GAP) + GAP + TH / 2, TW, TH, { group: g.id });
    });
    acts.forEach((a, k) => {
      const el = document.createElement('button');
      el.className = 'fan-item tile act';
      el.innerHTML = a.svg + `<span>${a.label}</span>`;
      el.addEventListener('click', () => { a.fn(); if (!a.keep) this.fan(false); this.refresh(); });
      add(el, -25 - 8 - (k + 1) * (TW + GAP) + GAP + TW / 2, 0, TW, 50, { act: a.id });
    });
  }
  setQuiet(on, save = true) {
    const app = this.app;
    app.settings.quiet = on;
    if (save) app.applySettings();
    $('ui').classList.toggle('quiet', on);
    $('fan').hidden = !on;
    if (!on) { this.navLevel = 'groups'; this.navPath = []; }   // (the panels back: from the top)
    if (on) { this.buildFan(); this.toast('Тихий режим: инструменты — в круглой кнопке'); }
    this.fan(false);
    this.refresh();
  }

  fan(open) {
    this.fanOpen = !!open && !!this.app.settings.quiet;
    if (this.fanOpen && this._fanW !== innerWidth) { this.buildFan(); this.renderFan?.(); }   // (the screen turned: the grid laid again)
    $('fan').classList.toggle('open', this.fanOpen);
    $('fan-shade').hidden = !this.fanOpen;
    $('ui').classList.toggle('fan-open', this.fanOpen);
  }

  renderFan() {
    if (!this.app.settings.quiet || !this.fanItems) return;
    const app = this.app;
    for (const it of this.fanItems) {
      if (it.group) it.el.classList.toggle('active', it.group === this.groupOf(app.tool));
      if (it.act === 'undo') it.el.disabled = !app.journal.canUndo && !app.busy();
    }
    const cur = document.querySelector(`#toolrow [data-tool="${app.tool}"] svg`);
    const key = app.tool;
    if (cur && this._fabKey !== key) { $('fab').innerHTML = cur.outerHTML; this._fabKey = key; }
  }

  toast(text) {
    const el = $('toast');
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(this._toastT);
    this._toastT = setTimeout(() => el.classList.remove('show'), 1600);
  }

  // ---- mode chips per tool ---------------------------------------------------------------------
  chips() {
    const app = this.app, t = app.tool;
    const C = (label, on, fn, cls = '') => ({ label, on, fn, cls });
    const PK = (title, list) => { for (const c of list) c.pick = title; return list; };   // (one of several: a slider, `renderPicks`)
    // a group of chips: opens its own row (and does what `self` does: selects it); `crumb` — its name on the path
    const G = (id, label, kids, crumb = null, self = null) => ({ id, label, kids, crumb: crumb || label.replace(/^\S+ · /, ''), on: self ? !!self.on : false, fn: self?.fn, cls: self?.cls || '' });
    // «Готово» on: another interior, or none
    if (this.readyRow) {
      const ew = app.wallTool.ext, done = () => { this.readyRow = false; this.navLevel = 'groups'; this.refresh(); };
      return app.objects.all('interior').length ? [C('🎲 Другой интерьер', false, () => { ew.reroll(); this.refresh(); }), C('✕ Убрать интерьер', false, () => { ew.ready(); done(); }, 'warn')] : [C('✨ Готово', false, () => { ew.ready(); this.refresh(); })];
    }
    if (t === 'camera') {
      const b = app.settings.backdrop, st = app.settings;
      const out = [
        C(st.orbit ? '■ Стоп облёт' : '▶ Облёт', st.orbit, () => { st.orbit = !st.orbit; app.applySettings(); }),
        G('bg', 'Фон', [
          C('Мастерская', b === 'workshop', () => app.setBackdrop('workshop')),
          ...Object.entries(PANOS).map(([k, v]) => C(v.name, b === k, () => app.setBackdrop(k))),
          C('Фото-фон', b === 'posters', () => app.setBackdrop('posters')),
        ]),
      ];
      // the time of day and the weather (outdoors only)
      if (b !== 'workshop' && app.sky) out.push(
        G('time', `🕓 ${app.sky.label()}`, [
          ...[[7, 'Утро'], [13, 'День'], [20.4, 'Закат'], [0, 'Ночь']].map(([h, l]) => C(l, false, () => { app.sky.setHour(h); })),
          ...DAY_LENGTHS.map((m) => C(m ? `Сутки ${m} мин` : 'Время стоит', (st.dayMin ?? 30) === m, () => { st.dayMin = m; app.applySettings(); })),
        ], 'Время'),
        G('weather', (st.weather || 'auto') === 'rain' ? '🌧 Погода' : '☀ Погода', Object.entries(WEATHER).map(([k, l]) => C(l, (st.weather || 'auto') === k, () => { st.weather = k; app.applySettings(); }))),
      );
      return out;
    }
    if (t === 'shovel') {
      return [
        C('Штыковая', app.settings.shovel === 'spade', () => { app.settings.shovel = 'spade'; app.applySettings(); }),
        C('Совковая', app.settings.shovel === 'scoop', () => { app.settings.shovel = 'scoop'; app.applySettings(); }),
      ];
    }
    if (t === 'hose') {
      const s = app.settings;
      return [['Тихо', PUMP[0]], ['Средне', PUMP[1]], ['Быстро', PUMP[2]]].map(([l, v]) => C(l, s.pump === v, () => { s.pump = v; app.applySettings(); }));
    }
    if (app.materialTools?.[t]) {
      const s = app.settings, bucket = s.matMode === 'bucket';
      const set = (o) => { Object.assign(s, o); app.applySettings(); };
      return [
        ...DELIVERY.map((v) => C(m3(v), !bucket && s.delivery === v, () => set({ matMode: 'deliver', delivery: v }))),
        C('Тачка 100 л', bucket, () => set({ matMode: 'bucket' })),
      ];
    }
    if (t === 'mark') {
      const m = app.markTool;
      const out = [
        C('Правка', m.mode === 'edit', () => m.setMode('edit')),
        C('＋ Котлован', m.mode === 'rect', () => m.setMode('rect')),
        C('＋ Траншея', m.mode === 'trench', () => m.setMode('trench')),
      ];
      // («Проект»: its sub-tabs off the menu for now)
      if (m.trench) out.push(C('✓ Готово', true, () => m.finishTrench()));
      if (m.rec?.kind === 'trench' && !m.trench) out.push(C('⛏ Выкопать', false, () => { digPit(app, m.rec); }));
      if (m.rec?.kind === 'rect' && !m.trench) { out.push(C('⛏ Выкопать', false, () => { digPit(app, m.rec); })); out.push(C('Подушка: песок 200', false, () => { bedPit(app, m.rec, 200, 'sand'); })); out.push(C('Подушка: щебень 200', false, () => { bedPit(app, m.rec, 200, 'g20'); })); }
      if (m.selected && !m.trench) out.push(C('Удалить контур', false, () => m.deleteSelected(), 'warn'));
      return out;
    }
    if (t === 'column') {
      // «Фундамент → Колонны и сваи»: the sizes first (the section, the height by the courses, the
      // slope and its side), then the stages; the concrete — «Бетон»
      const cw = app.wallTool.col, s = app.settings, CS = cw.stage;
      const cset = (o) => { Object.assign(s, o); app.applySettings(); if ('colCourse' in o || 'colType' in o) { cw.preview(); cw.restyle(); } this.refresh(); };
      return [
        // (the kind and the masonry the height goes by: chips; the section, the height, the slope and its
        // side: the sliders under them — they show the picked column's own sizes)
        G('csize', 'Размеры', [
          ...Object.entries(TYPE_NAMES).map(([k, l]) => C(l, cw.type === k, () => cset({ colType: k }))),
          ...Object.entries(COURSES).map(([k, q]) => C('По кладке: ' + q.name, cw.course === k, () => cset({ colCourse: k, colN: null }))),
        ]),
        ...COL_TABS.map(([k, l], i) => C(`${i + 1} · ${l}`, CS === k, () => cset({ colStage: k }))),
        C('Удалить', CS === 'del', () => cset({ colStage: 'del' }), 'warn'),
      ];
    }
    if (t === 'spile') {
      // «Фундамент → Винтовые сваи»: the sizes, then the stages in their order; a stage after the pegs — by a touch, or the whole field
      const sp = app.spileTool, s = app.settings, L = sp.stage, en = LANG === 'en', set = (o) => { Object.assign(s, o); app.applySettings(); this.refresh(); }, m = (v) => { const q = (v / 1000).toFixed(1); return en ? q : q.replace('.', ','); };
      const out = [G('spsize', en ? 'Sizes' : 'Размеры', [
        ...PK(en ? 'Spacing' : 'Шаг свай', [[1500, en ? 'two storeys' : '2 этажа'], [2000, en ? 'one storey, 150 timber' : '1 этаж, брус 150'], [2500, en ? 'one storey, 200 timber' : '1 этаж, брус 200']].map(([v, l]) => C(en ? `${m(v)} m — ${l}` : `${m(v)} м — ${l}`, sp.step === v, () => set({ spStep: v })))),
        ...PK(en ? 'Over the ground' : 'Над землёй', [300, 400, 500, 600].map((v) => C(en ? `${v} mm` : `${v} мм`, sp.up0 === v, () => set({ spUp: v })))),
      ])];
      SP_STAGES.forEach(([k, ru, e], i) => out.push(C(`${i + 1} · ${en ? e : ru}`, L === k, () => set({ spStage: k }))));
      if (L !== 'mark' && L !== 'del') { const n = sp.waiting().length; if (n) out.push(C(en ? `▶ Whole field: ${n}` : `▶ Всё поле: ${n}`, false, () => { sp.field(); this.refresh(); })); }
      out.push(C(en ? 'Delete' : 'Удалить', L === 'del', () => set({ spStage: 'del' }), 'warn'));
      return out;
    }
    if (t === 'sill') {
      // «Фундамент → Обвязка»: the timber's size (one for a house — fixed by its first beam), then the stages
      const sl = app.sillTool, s = app.settings, L = sl.stage, en = LANG === 'en', set = (o) => { Object.assign(s, o); app.applySettings(); this.refresh(); };
      const out = [G('slsize', en ? 'Sizes' : 'Размеры', PK(en ? 'Timber' : 'Брус', [150, 200].map((v) => C(en ? `${v} × ${v}, joists 50 × ${v}` : `${v} × ${v}, лаги 50 × ${v}`, sl.w === v, () => { if (app.objects.all('sill').length) app.ui.toast(en ? 'The beams already laid keep their size; this is for the next house' : 'Уже уложенная обвязка остаётся своего размера — это для следующего дома'); set({ slW: v }); }))))];
      SILL_STAGES.forEach(([k, ru, e], i) => out.push(C(`${i + 1} · ${en ? e : ru}`, L === k, () => set({ slStage: k }))));
      if (L !== 'del') { const n = sl.waiting().length; if (n) out.push(C(en ? `▶ Whole field: ${n}` : `▶ Всё поле: ${n}`, false, () => { sl.field(); this.refresh(); })); }
      out.push(C(en ? 'Delete' : 'Удалить', L === 'del', () => set({ slStage: 'del' }), 'warn'));
      return out;
    }
    if (t === 'logs') {
      // «Стены → Брус»: what is in the walls (openings, inner walls), then the courses, the casing
      const lt = app.logTool, s = app.settings, L = lt.stage, en = LANG === 'en', set = (o) => { Object.assign(s, o); app.applySettings(); this.refresh(); };
      const op = (k, ru, e) => C(en ? e : ru, L === 'plan' && lt.op === k, () => set({ lgStage: 'plan', lgOp: k }));
      const out = [G('lgplan', `1 · ${en ? LOG_STAGES[0][2] : LOG_STAGES[0][1]}`, [
        ...PK(en ? 'Window' : 'Окно', [900, 1200, 1500, 1800].map((v) => op('w' + v, `${v} × 1290`, `${v} × 1290`))), ...PK(en ? 'Door' : 'Дверь', [1000, 1800].map((v) => op('d' + v, `${v} × 2145`, `${v} × 2145`))), op('inner', 'Перегородка из бруса', 'Inner timber wall'),
        ...(app.objects.all('log').length ? [] : PK(en ? 'Wall height' : 'Высота стен', [[18, '2,57'], [20, '2,86']].map(([v, h]) => C(en ? `${h.replace(',', '.')} m — ${v} courses` : `${h} м — ${v} венцов`, lt.n === v, () => { for (const r of app.objects.all('lhouse')) app.journal.act('timber-plan', {}, app.clock, () => app.objects.update(r.id, { n: v })); set({ lgN: v }); })))),
      ], null, C('', L === 'plan', () => set({ lgStage: 'plan' })))];
      LOG_STAGES.slice(1).forEach(([k, ru, e], i) => out.push(C(`${i + 2} · ${en ? e : ru}`, L === k, () => set({ lgStage: k }))));
      if (L === 'lay' && lt.waiting().length) out.push(C(en ? '▶ A course' : '▶ Венец', false, () => { lt.field(); this.refresh(); }), C(en ? '▶▶ All the walls' : '▶▶ Все стены', false, () => { lt.field(true); this.refresh(); }));
      if (L === 'case') { const n = lt.waiting().length; if (n) out.push(C(en ? `▶ All openings: ${n}` : `▶ Все проёмы: ${n}`, false, () => { lt.field(); this.refresh(); })); }
      out.push(C(en ? 'Delete' : 'Удалить', L === 'del', () => set({ lgStage: 'del' }), 'warn'));
      return out;
    }
    if (t === 'wall') {
      const wt = app.wallTool, s = app.settings;
      const set = (o) => { Object.assign(s, o); app.applySettings(); app.ui.refresh(); };
      const lay = (o) => { if (wt.mode !== 'lay') wt.setMode('lay'); set(o); };
      const wk = s.wallKind || 'block', L = wt.mode === 'lay';
      const K = (k, l) => C(l, L && wk === k, () => lay({ wallKind: k }));
      const has = (...ks) => L && ks.includes(wk);
      // the masonry
      // (the brick: the filler one, or a facing one of its colour)
      const bf = FACING[s.brickFace] ? s.brickFace : null;
      const brickG = G('brickG', 'Кирпич', [
        C('Забутовочный', has('brick') && !bf, () => lay({ wallKind: 'brick', brickFace: null })),
        G('brickF', 'Облицовочный', Object.entries(FACING).filter(([, F]) => !F.old).map(([k, F]) => C('◼ ' + F.name, has('brick') && bf === k, () => lay({ wallKind: 'brick', brickFace: k }))), null, C('', has('brick') && !!bf, () => lay({ wallKind: 'brick', brickFace: bf || 'red' }))),
      ], null, C('', has('brick'), () => lay({ wallKind: 'brick' })));
      // (the damp-proof course: a tab of its own in the walls — the owner, 2026-11-28; it goes on before any course)
      const dpcG = G('dpc', 'Гидроизоляция', [[400, 'Под газоблок 300 — 400 мм'], [480, 'Под кирпич 380 — 480 мм'], [1300, 'Под шлакоблок 1190 — 1300 мм']].map(([w, l]) => C(l, wk === 'dpc' && (+s.dpcW || 400) === w, () => lay({ wallKind: 'dpc', dpcW: w }))), null, C('', L && wk === 'dpc', () => lay({ wallKind: 'dpc' })));
      const masonry = [
        K('block', 'Газоблок'), brickG, K('cinder', 'Шлакоблок'), K('ublock', 'U-блок')];
      // («↻ Повернуть»: a button on the right, over «Ряд»)
      if (has('block', 'brick', 'cinder')) masonry.push(C(wk === 'brick' ? '½ кирпича' : '½ блока', !!s.wallHalf, () => set({ wallHalf: !s.wallHalf })));
      // the budget: pallets bought onto the plot (the units laid come off them)
      if (app.budget?.on) masonry.push(G('shop', '🛒 Купить поддон', Object.entries(PALLETS).map(([k, P]) => C(`${P.short} · ${P.n} шт · $${P.usd} (на участке ${app.budget.stockOf(k)})`, false, () => { app.budget.buy(k); this.refresh(); })), 'Купить'));
      // the roof: its layer → the colour
      const RL = s.roofLayer || 'vap';
      const roof = ROOF_LAYERS.map(([k, l], i) => {
        const c = C(`${i + 1} · ${l}`, has('roof') && RL === k, () => lay({ wallKind: 'roof', roofLayer: k }));
        if (k === 'mem') return G('mem', c.label, Object.entries(MEM_COLOURS).map(([q, [n]]) => C('◼ ' + n, (s.roofMem || 'grey') === q, () => lay({ wallKind: 'roof', roofLayer: 'mem', roofMem: q }))), null, c);
        if (k === 'cop') return G('cop', c.label, Object.entries(COP_COLOURS).map(([q, [n]]) => C('◼ ' + n, (s.roofCop || 'zinc') === q, () => lay({ wallKind: 'roof', roofLayer: 'cop', roofCop: q }))), null, c);
        return c;
      });
      // the facade: its layer → the texture, the colour / the panel
      const FL = s.facLayer || 'eps';
      const facade = FAC_LAYERS.map(([k, l], i) => {
        const c = C(`${i + 1} · ${l}`, has('facade') && FL === k, () => lay({ wallKind: 'facade', facLayer: k }));
        if (k === 'pl') return G('pl', c.label, [
          ...Object.entries(PLASTER_KINDS).map(([q, n]) => C('▦ ' + n, (s.facTex || 'bark') === q, () => lay({ wallKind: 'facade', facLayer: 'pl', facTex: q }))),
          ...Object.entries(PLASTER_COLOURS).map(([q, [n]]) => C('◼ ' + n, (s.facCol || 'white') === q, () => lay({ wallKind: 'facade', facLayer: 'pl', facCol: q }))),
        ], null, c);
        if (k === 'pan') {
          // the panels: the type (stone, clinker, planks) → its colour
          const cur = s.facPanel || 'stone:sandstone';
          return G('pan', c.label, Object.entries(PANEL_TYPES).filter(([t, [, cols]]) => !VENT(`${t}:${Object.keys(cols)[0]}`)).map(([t, [tn, cols]]) => G('pt' + t, tn, Object.entries(cols).map(([q, [n]]) => C('◼ ' + n, cur === `${t}:${q}`, () => lay({ wallKind: 'facade', facLayer: 'pan', facPanel: `${t}:${q}` }))), null, C('', cur.startsWith(t + ':'), () => lay({ wallKind: 'facade', facLayer: 'pan', facPanel: `${t}:${Object.keys(cols)[0]}` })))), null, c);
        }
        return c;
      });
      // the ventilated facade: its stages; the panels → the material → its colour
      const vent = FAC_VLAYERS.map(([k, l], i) => {
        const c = C(`${i + 1} · ${l}`, has('facade') && FL === k, () => lay({ wallKind: 'facade', facLayer: k }));
        if (k !== 'vp') return c;
        const cur = s.facVent || 'porc:concrete';
        return G('vp', c.label, Object.entries(PANEL_TYPES).filter(([t, [, cols]]) => VENT(`${t}:${Object.keys(cols)[0]}`)).map(([t, [tn, cols]]) => G('vt' + t, tn, Object.entries(cols).map(([q, [n]]) => C('◼ ' + n, cur === `${t}:${q}`, () => lay({ wallKind: 'facade', facLayer: 'vp', facVent: `${t}:${q}` }))), null, C('', cur.startsWith(t + ':'), () => lay({ wallKind: 'facade', facLayer: 'vp', facVent: `${t}:${Object.keys(cols)[0]}` })))), null, c);
      });
      const isV = FAC_VLAYERS.some(([k]) => k === FL);
      // the pitched roof: its type, pitch, covering (and colour), then the stages
      const po = wt.proof.opts(), pr = wt.proof.target, wsel = wt.proof.wing;   // (a roof with its rafters up: the menu is for the next one)
      const pset = (o, ch) => { lay({ wallKind: 'proof', ...o }); wt.proof.applyOpts(ch); };
      const wingName = (w, i) => `Крыло ${i + 1} · ${(2 * w.A / (1 / 1000 / (9000 / 860)) / 1000).toFixed(1).replace('.', ',')}×${(2 * w.B / (1 / 1000 / (9000 / 860)) / 1000).toFixed(1).replace('.', ',')} м`;
      const proof = [
        // (a house of several wings: each its own type — the wing first)
        ...(pr && pr.wings.length > 1 ? [G('pwing', wsel >= 0 ? `Крыло ${wsel + 1}` : 'Все крылья', [C('Все крылья', wsel < 0, () => set({ wallKind: 'proof', proofWing: -1 })), ...pr.wings.map((w, i) => C(wingName(w, i), wsel === i, () => set({ wallKind: 'proof', proofWing: i })))], 'Крыло')] : []),
        G('ptype', `Тип: ${ROOF_TYPES[po.style]}`, Object.entries(ROOF_TYPES).map(([k, l]) => C(l, po.style === k, () => pset({ proofType: k }, { style: k }))), 'Тип'),
        G('ppitch', `Уклон ${po.pitch}°`, [
          ...[-5, -1, 1, 5].map((d) => { const v = Math.max(PITCH_RANGE[po.style][0], Math.min(PITCH_RANGE[po.style][1], po.pitch + d)); return C(`${d > 0 ? '+' : '−'}${Math.abs(d)}°`, false, () => pset({ proofPitch: v }, { pitch: v })); }),
          ...PITCHES[po.style].map((v) => C(`${v}°`, po.pitch === v, () => pset({ proofPitch: v }, { pitch: v }))),
        ], 'Уклон'),
        ...(pr ? [po.style === 'mono' ? C('↻ Скат', false, () => { lay({ wallKind: 'proof' }); wt.proof.turnSlope(); }) : C('↻ Конёк', false, () => { lay({ wallKind: 'proof' }); wt.proof.turnRidge(); })] : []),
        G('pcover', COVERS[po.cover.kind], Object.entries(COVERS).map(([k, l]) => G('pc' + k, l, Object.entries(COVER_COLOURS[k]).map(([q, [n]]) => C('◼ ' + n, po.cover.kind === k && po.cover.col === q, () => pset({ proofCover: k, proofCol: q }, { cover: true }))), null, C('', po.cover.kind === k, () => pset({ proofCover: k }, { cover: true })))), 'Покрытие'),
        // the gutters: the kind → the colour (changed on the roof at once when they hang)
        G('pgut', `Водосток: ${GUTTERS[po.gut.kind]}`, Object.entries(GUTTERS).map(([k, l]) => G('pg' + k, l, Object.entries(GUTTER_COLOURS).map(([q, [n]]) => C('◼ ' + n, po.gut.kind === k && po.gut.col === q, () => pset({ proofGut: k, proofGutCol: q, proofStage: 'gutter' }, { gut: true }))), null, C('', po.gut.kind === k, () => pset({ proofGut: k, proofStage: 'gutter' }, { gut: true })))), 'Водосток'),
        ...PROOF_STAGES.map(([k, l], i) => C(`${i + 1} · ${l}`, has('proof') && (s.proofStage || 'plate') === k, () => lay({ wallKind: 'proof', proofStage: k }))),
      ];
      // the blind area: the width, then its stages (the top: concrete or paving and its colour)
      const BL = s.blindLayer || 'form', bset = (o) => lay({ wallKind: 'blind', ...o });
      const blind = [
        G('bw', `Ширина ${(s.blindW || 1000) / 1000} м`.replace('.', ','), BLIND_WIDTHS.map((v) => C(`${v / 1000} м`.replace('.', ','), (s.blindW || 1000) === v, () => bset({ blindW: v, blindLayer: 'form' }))), 'Ширина'),
        ...BLIND_LAYERS.map(([k, l], i) => {
          const c = C(`${i + 1} · ${k === 'fin' ? BLIND_FIN[s.blindFin || 'conc'] : l}`, has('blind') && BL === k, () => bset({ blindLayer: k }));
          // (sand, gravel: tipped off the shovel, or the rake over it)
          if (k === 'sand' || k === 'grav') return G('b' + k, c.label, [C('Сыпать лопатой', has('blind') && BL === k && (s.blindAct || 'pour') === 'pour', () => bset({ blindLayer: k, blindAct: 'pour' })), C('Грабли', has('blind') && BL === k && s.blindAct === 'rake', () => bset({ blindLayer: k, blindAct: 'rake' })), C(`Правило — ровно ${k === 'sand' ? 60 : 120} мм`, has('blind') && BL === k && s.blindAct === 'rule', () => bset({ blindLayer: k, blindAct: 'rule' }))], null, c);
          if (k !== 'fin') return c;
          return G('bfin', c.label, [C('Бетон', (s.blindFin || 'conc') === 'conc', () => bset({ blindLayer: 'fin', blindFin: 'conc' })), G('btile', 'Плитка', Object.entries(TILE_COLOURS).map(([q, [n]]) => C('◼ ' + n, s.blindFin === 'tile' && (s.blindCol || 'grey') === q, () => bset({ blindLayer: 'fin', blindFin: 'tile', blindCol: q }))), null, C('', s.blindFin === 'tile', () => bset({ blindLayer: 'fin', blindFin: 'tile' })))], null, c);
        }),
      ];
      // the pool: its stages (the mosaic: its colour; the coping: its stone; the water: in / out)
      const PL = s.poolLayer || 'pit', plset = (o) => lay({ wallKind: 'pool', ...o });
      const pool = POOL_LAYERS.map(([k, l], i) => {
        const c = C(`${i + 1} · ${l}`, has('pool') && PL === k, () => plset({ poolLayer: k }));
        if (k === 'pit') return G('ppit', c.label, [C('Разметить', has('pool') && PL === 'pit', () => plset({ poolLayer: 'pit' })), C('↻ Повернуть', !!s.poolTurn, () => plset({ poolLayer: 'pit', poolTurn: !s.poolTurn })), C('📏 Замер', !!s.poolMeasure, () => plset({ poolMeasure: !s.poolMeasure }))], null, c);
        if (k === 'tile') return G('ptile', c.label, Object.entries(MOSAICS).map(([q, [n]]) => C('◼ ' + n, (s.poolMos || 'turq') === q, () => plset({ poolLayer: 'tile', poolMos: q }))), null, c);
        if (k === 'cope') return G('pcope', c.label, Object.entries(COPES).map(([q, [n]]) => C('◼ ' + n, (s.poolCope || 'trav') === q, () => plset({ poolLayer: 'cope', poolCope: q }))), null, c);
        if (k === 'dig') return G('pdig', c.label, [C('Копать по разметке', has('pool') && PL === 'dig', () => plset({ poolLayer: 'dig' })), C('📏 Замер', !!s.poolMeasure, () => plset({ poolMeasure: !s.poolMeasure }))], null, c);
        if (k === 'base') return G('pbase', c.label, [
          ...Object.entries(DECKS).map(([q, D]) => C('▦ ' + D.name, wt.pool.deckKey === q, () => plset({ poolLayer: 'base', poolDeck: q }))),
          ...DECK_WIDTHS.map((w) => C(`Ширина ${(w / 1000).toString().replace('.', ',')} м`, wt.pool.deckW === w, () => plset({ poolLayer: 'base', poolDeckW: w }))),
        ], null, c);
        if (k === 'water') return G('pwater', c.label, [C('Наполнить', s.poolWater !== 'drain', () => plset({ poolLayer: 'water', poolWater: 'fill' })), C('Слить', s.poolWater === 'drain', () => plset({ poolLayer: 'water', poolWater: 'drain' }))], null, c);
        return c;
      });
      // the garden: the path's stages (the width when it is set out; the pavers and their colour)
      const lw = wt.land, isLawn = lw.what === 'lawn', lset = (o) => lay({ wallKind: 'land', landWhat: 'path', ...o }), gset = (o) => lay({ wallKind: 'land', landWhat: 'lawn', ...o });
      // (the path by hand: the width and the corners' radius — the sliders; the corners straight or rounded;
      // the pavers: each kind opens its colours)
      const pw = lw.pw, PS = pw.L;
      const paths = PATH_LAYERS2.map(([k, l], i) => {
        const c = C(`${i + 1} · ${l}`, has('land') && lw.what === 'path' && PS === k, () => lset({ pathLayer: k }));
        if (k === 'set') return G('lset', c.label, [C('Прямые углы', !pw.roundOn, () => { lset({ pathLayer: 'set', pathCorner: 'sharp' }); pw.restyle(); }), C('Скруглённые углы', pw.roundOn, () => { lset({ pathLayer: 'set', pathCorner: 'round' }); pw.restyle(); })], null, c);
        if (k === 'pave') return G('lpave', c.label, Object.entries(PAVERS).map(([q, P]) => G('lp' + q, '▦ ' + P.name, Object.entries(PAVE_COLS).map(([cq, [n]]) => C('◼ ' + n, pw.paver === q && pw.col === cq, () => lset({ pathLayer: 'pave', pathPaver: q, pathCol: cq }))), null, C('', pw.paver === q, () => lset({ pathLayer: 'pave', pathPaver: q })))), null, c);
        return c;
      });
      const lawn = LAWN_LAYERS2.map(([k, l], i) => {
        const c = C(`${i + 1} · ${l}`, has('land') && isLawn && lw.lw.L === k, () => gset({ lawnLayer: k }));
        if (k === 'grass') return G('lgrass', c.label, Object.entries(LAWN_HOW).map(([q, n]) => C(n, lw.how === q, () => gset({ lawnLayer: 'grass', lawnHow: q }))), null, c);
        return c;
      });
      const ew = wt.ext, eset = (o) => lay({ wallKind: 'ext', ...o });
      const porch = PORCH_LAYERS.map(([k, l], i) => {
        const c = C(`${i + 1} · ${l}`, has('ext') && ew.what === 'porch' && ew.layer === k, () => eset({ extWhat: 'porch', porchLayer: k }));
        if (k === 'tile') return G('ptile2', c.label, Object.entries(PORCH_TILES).map(([q, [n]]) => C('◼ ' + n, ew.tile === q, () => eset({ extWhat: 'porch', porchLayer: 'tile', porchTile: q }))), null, c);
        return c;
      });
      // the windows in the roof (a slope or a flat roof): the size, the colour of the frame
      const rwin = [
        ...Object.entries(RWIN_TYPES).map(([k, [l]]) => C(l, has('rwin') && (s.rwinType || 'pivot') === k, () => lay({ wallKind: 'rwin', rwinType: k }))),
        ...Object.entries(RWIN).map(([k, [l]]) => C(l, has('rwin') && (s.rwinKey || 's2') === k, () => lay({ wallKind: 'rwin', rwinKey: k }))),
        ...Object.entries(RWIN_COLOURS).map(([k, [l]]) => C('◼ ' + l, (s.rwinCol || 'graphite') === k, () => lay({ wallKind: 'rwin', rwinCol: k }))),
      ];
      const pick = (list, key, kind, def) => list.map(([k, l]) => Object.assign(C(l, has(kind) && (s[key] || def) === k, () => lay({ wallKind: kind, [key]: k })), { pic: k }));   // (a card with its picture: scripts/opening-cards.mjs)
      const del = () => C('Удалить', wt.mode === 'delete', () => wt.setMode('delete'), 'warn');
      const hid = (n) => ({ ...n, hidden: true });
      // the top row's own groups (hidden here: opened from there), then the walls themselves
      return [
        hid(G('facade', 'Фасад', [G('wet', 'Мокрый фасад', facade, null, C('', has('facade') && !isV, () => lay({ wallKind: 'facade', facLayer: isV ? 'eps' : FL }))), G('vent', 'Вентфасад', vent, null, C('', has('facade') && isV, () => lay({ wallKind: 'facade', facLayer: isV ? FL : 'br' }))), G('fascia', 'Кант перекрытий', Object.entries(FASCIA_COLOURS).map(([k, [n]]) => C(n, has('fascia') && (s.fasciaCol || 'ral7016') === k, () => lay({ wallKind: 'fascia', fasciaCol: k }))), null, C('', has('fascia'), () => lay({ wallKind: 'fascia' }))), C(s.facArea ? '▦ Площадью: вкл' : '▦ Площадью', !!s.facArea, () => { lay({ wallKind: 'facade', facArea: !s.facArea }); if (!s.facArea) return; app.ui.toast('Площадью: проведите пальцем по стене от угла до угла участка — утеплитель, минвата или панели лягут на весь участок, швы вразбежку, у проёмов подрезка'); }), del()], null, C('', has('facade'), () => lay({ wallKind: 'facade' })))),
        hid(G('win', 'Окна и двери', [
          G('wins', 'Окна', [...pick([['pvc1', '1 · ПВХ 1 ств.'], ['pvc2', '2 · ПВХ 2 ств.'], ['pvc3', '3 · ПВХ 3 ств.'], ['pano', '4 · Панорамное'], ['floor', '5 · Витраж в пол'], ['corner', '6 · Угловое остекление'], ['portal', '7 · Портал']], 'windowKey', 'window', 'pvc2'), G('wcol', `Цвет: ${WIN_COLOURS[s.winCol || 'white'][0]}`, Object.entries(WIN_COLOURS).map(([k, [l]]) => C('◼ ' + l, (s.winCol || 'white') === k, () => lay({ wallKind: 'window', winCol: k }))), 'Цвет')], null, C('', has('window'), () => lay({ wallKind: 'window' }))),
          G('door', 'Двери', pick([['door1', '1 · Стальная'], ['door2', '2 · Хай-тек'], ['door3', '3 · Дуб'], ['door4', '4 · Белая со стеклом'], ['door5', '5 · Двустворчатая'], ['door6', '6 · С боковым стеклом'], ['door7', '7 · Белая стальная'], ['door8', '8 · Орех со стёклами'], ['door9', '9 · Орех, полоса стекла'], ['door10', '10 · Калитка к воротам']], 'doorKey', 'door', 'door1'), null, C('', has('door'), () => lay({ wallKind: 'door' }))),
          G('garage', 'Гаражные ворота', pick([['gar1', '1 · Секционные'], ['gar2', '2 · Рулонные'], ['gar3', '3 · Распашные, дерево'], ['gar4', '4 · Скрытые, под отделку'], ['gar5', '5 · Подъёмные, белые'], ['gar6', '6 · Антрацит с остеклением']], 'doorKey', 'door', 'gar1'), null, C('', has('door') && String(s.doorKey).startsWith('gar'), () => lay({ wallKind: 'door', doorKey: 'gar1' }))),
          C('Стеклянное ограждение', has('rail'), () => lay({ wallKind: 'rail' })),
          del(),
        ], null, C('', has('window', 'door', 'rail')))),
        hid(G('roofs', 'Кровля', [
          G('proof', 'Скатная крыша', proof, null, C('', has('proof'), () => lay({ wallKind: 'proof' }))),
          G('roof', 'Плоская кровля', roof, null, C('', has('roof'), () => lay({ wallKind: 'roof' }))),
          G('rwin', 'Окна в крышу', rwin, null, C('', has('rwin'), () => lay({ wallKind: 'rwin' }))),
          del(),
        ], null, C('', has('proof', 'roof', 'rwin')))),
        hid(G('blind', 'Отмостка', [...blind, del()], null, C('', has('blind'), () => lay({ wallKind: 'blind' })))),
        hid(G('pool', 'Бассейн', [...pool, del()], null, C('', has('pool'), () => lay({ wallKind: 'pool' })))),
        hid(G('ext', 'Экстерьер', [G('flights', 'Освещение фасада', [...Object.entries(FLIGHTS).map(([q, F]) => C(F.name, has('ext') && ew.what === 'light' && ew.lightKind === q, () => eset({ extWhat: 'light', flKind: q }))), ...Object.entries(FLIGHT_TEMPS).map(([q, [n]]) => C('◐ ' + n, ew.lightTemp === q, () => eset({ extWhat: 'light', flTemp: q })))], null, C('', has('ext') && ew.what === 'light', () => eset({ extWhat: 'light' }))), G('canopies', 'Козырьки', Object.entries(CANOPIES).map(([q, K]) => C(K.name, has('ext') && ew.what === 'canopy' && (app.settings.canopyStyle || 'glass') === q, () => eset({ extWhat: 'canopy', canopyStyle: q }))), null, C('', has('ext') && ew.what === 'canopy', () => eset({ extWhat: 'canopy' }))), C('Номер дома', has('ext') && ew.what === 'number', () => eset({ extWhat: 'number' })), del()], null, C('', has('ext'), () => lay({ wallKind: 'ext' })))),
        hid(G('siteprop', 'Площадка', (() => {
          const pw = wt.prop, pm = pw.mode, pz = (o) => lay({ wallKind: 'siteprop', ...o });
          return [
            C('Переставить', has('siteprop') && pm === 'move', () => pz({ propMode: 'move' })),
            C('Повернуть', has('siteprop') && pm === 'turn', () => pz({ propMode: 'turn' })),
            G('propAdd', 'Поставить', Object.entries(PROPS).map(([k, P]) => C(P.name, has('siteprop') && pm === k, () => pz({ propMode: k })))),
            C('Убрать', has('siteprop') && pm === 'del', () => pz({ propMode: 'del' }), 'warn'),
          ];
        })(), null, C('', has('siteprop'), () => lay({ wallKind: 'siteprop' })))),
        hid(G('fence', 'Забор', (() => {
          const fw = wt.fence, FL = fw.L, fz = (o) => lay({ wallKind: 'fence', ...o }), tab = (k, i) => C(`${i + 1} · ${F2_TABS[i][1]}`, has('fence') && FL === k, () => fz({ f2Layer: k }));
          return [
            tab('line', 0), tab('holes', 1),
            G('f2posts', `3 · ${F2_TABS[2][1]}`, [
              G('f2psize', 'Размеры', [C('Квадратный', fw.postSh === 'sq', () => fz({ f2Layer: 'posts', postSh: 'sq' })), C('Круглый', fw.postSh === 'rd', () => fz({ f2Layer: 'posts', postSh: 'rd' }))]),
              C('Установка', has('fence') && FL === 'posts', () => fz({ f2Layer: 'posts' })),
            ], null, C('', has('fence') && FL === 'posts', () => fz({ f2Layer: 'posts' }))),
            G('f2rails', `4 · ${F2_TABS[3][1]}`, [G('f2rsize', 'Размеры', Object.entries(RAIL_SECS).map(([k, q]) => C('Сечение ' + q.name, fw.railSec === k, () => fz({ f2Layer: 'rails', railSec: k }))))], null, C('', has('fence') && FL === 'rails', () => fz({ f2Layer: 'rails' }))),
            G('f2fill', `5 · ${F2_TABS[4][1]}`, Object.entries(FENCE_KINDS).map(([q, K]) => G('f2k' + q, K.name, K.cols.map((c) => C('◼ ' + FENCE_COLS[c][0], fw.kind === q && fw.col === c, () => fz({ f2Layer: 'fill', fenceKind: q, fenceCol: c }))), null, C('', fw.kind === q, () => fz({ f2Layer: 'fill', fenceKind: q })))), null, C('', has('fence') && FL === 'fill', () => fz({ f2Layer: 'fill' }))),
            G('f2gate', `6 · ${F2_TABS[5][1]}`, [G('f2gates', 'Ворота', Object.entries(GATES).filter(([, T]) => T.gate).map(([q, T]) => C(T.name, fw.gateType === q, () => fz({ f2Layer: 'gate', gateType: q })))), G('f2wick', 'Калитки', Object.entries(GATES).filter(([, T]) => !T.gate).map(([q, T]) => C(T.name, fw.gateType === q, () => fz({ f2Layer: 'gate', gateType: q })))), C('◧ Петли слева', (app.settings.gateHinge || 'L') === 'L', () => fw.setGateWay({ gateHinge: 'L' })), C('◨ Петли справа', app.settings.gateHinge === 'R', () => fw.setGateWay({ gateHinge: 'R' })), C('↗ Открывать вперёд', (app.settings.gateSwing || 'front') === 'front', () => fw.setGateWay({ gateSwing: 'front' })), C('↙ Открывать назад', app.settings.gateSwing === 'back', () => fw.setGateWay({ gateSwing: 'back' }))], null, C('', has('fence') && FL === 'gate', () => fz({ f2Layer: 'gate' }))),
            del(),
          ];
        })(), null, C('', has('fence'), () => lay({ wallKind: 'fence' })))),
        hid(G('land', 'Благоустройство', [G('path', 'Дорожка', paths, null, C('', has('land') && !isLawn, () => lset({}))), G('lawn', 'Газон', lawn, null, C('', has('land') && isLawn, () => gset({}))), G('plants', 'Растения', [['tree', 'Деревья'], ['bush', 'Кустарники'], ['flower', 'Цветы и клумбы'], ['pot', 'В кашпо']].map(([gq, gn]) => { const ks = Object.entries(PLANTS).filter(([, P]) => P.grp === gq); return G('pl' + gq, gn, ks.map(([q, P]) => C(P.name, has('land') && lw.what === 'plant' && lw.plantKind === q, () => lay({ wallKind: 'land', landWhat: 'plant', plantKind: q }))), null, C('', has('land') && lw.what === 'plant' && PLANTS[lw.plantKind].grp === gq, () => lay({ wallKind: 'land', landWhat: 'plant', plantKind: ks[0][0] }))); }), null, C('', has('land') && lw.what === 'plant' && !PLANTS[lw.plantKind].light, () => lay({ wallKind: 'land', landWhat: 'plant', plantKind: 'tree' }))), G('lights', 'Освещение', [['path', 'У дорожки'], ['accent', 'Подсветка'], ['deco', 'Декоративные'], ['post', 'Фонарные столбы']].map(([gq, gn]) => { const ks = Object.entries(PLANTS).filter(([, P]) => P.lgrp === gq); return G('li' + gq, gn, ks.map(([q, P]) => C(P.name, has('land') && lw.what === 'plant' && lw.plantKind === q, () => lay({ wallKind: 'land', landWhat: 'plant', plantKind: q }))), null, C('', has('land') && lw.what === 'plant' && PLANTS[lw.plantKind].lgrp === gq, () => lay({ wallKind: 'land', landWhat: 'plant', plantKind: ks[0][0] }))); }), null, C('', has('land') && lw.what === 'plant' && !!PLANTS[lw.plantKind].light, () => lay({ wallKind: 'land', landWhat: 'plant', plantKind: 'bollard' }))), del()], null, C('', has('land'), () => lay({ wallKind: 'land' })))),
        dpcG,
        // (the stairs — the owner, 2026-12-09: a tab of the walls; cast (its sizes, its stages) or a ready model)
        (() => {
          const sw = wt.stair, sk = (o) => lay({ wallKind: 'stair', ...o }), on = has('stair'), ST = sw.stage, cast = sw.kind === 'conc';
          const flip = C('↻ Другая сторона', !!s.stairFlip, () => set({ stairFlip: !s.stairFlip }));
          // (the well in the slab for it — the owner, 2026-12-12: «где поле для лестницы?» — it was the walls' «opening» mode on the slab's
          // plywood, with no button since 259: here, the first thing of the stair)
          const well = C('Проём в перекрытии', wt.mode === 'opening' && wk === 'stair', () => { Object.assign(s, { wallKind: 'stair' }); app.applySettings(); wt.setMode('opening'); app.ui.refresh(); });
          return G('stair', 'Лестница', [
            well,
            G('stairC', 'Бетонная', [
              G('stsize', 'Размеры', [flip], null, C('', on && cast && ST === 'size', () => sk({ stairKind: 'conc', stairStage: 'size' }))),
              ...STAIR_TABS.map(([k, l], i) => C(`${i + 1} · ${l}`, on && cast && ST === k, () => sk({ stairKind: 'conc', stairStage: k }))),
              C('Удалить', on && cast && ST === 'del', () => sk({ stairKind: 'conc', stairStage: 'del' }), 'warn'),
            ], null, C('', on && cast, () => sk({ stairKind: 'conc' }))),
            G('stairR', 'Готовая', [
              ...Object.entries(STAIR_MODELS).map(([k, M]) => C(M.name, on && !cast && sw.model === k, () => sk({ stairKind: 'ready', stairModel: k }))),
              flip,
              C('Удалить', on && !cast && ST === 'del', () => sk({ stairKind: 'ready', stairStage: 'del' }), 'warn'),
            ], null, C('', on && !cast, () => sk({ stairKind: 'ready' }))),
          ], null, C('', on, () => sk({})));
        })(),
        G('masonry', 'Кладка', masonry, null, C('', has('block', 'brick', 'ublock', 'cinder'))),
        G('lintel', 'Перемычки', [K('lintel', 'Готовая перемычка'), K('lform', 'Опалубка перемычки'), K('prop', 'Подпорка')], null, C('', has('lintel', 'lform', 'prop'))),
        // (the cage of U-blocks, lintels, ring beams: a tab of the walls — the owner, 2026-12-12)
        K('ucage', 'Каркас'),
        G('mono', 'Монолит', [K('belt', 'Опалубка пояса'), K('studs', 'Шпильки'), G('slab', 'Перекрытие', [C('По контуру стен', has('slab') && s.slabShape !== 'solid', () => lay({ wallKind: 'slab', slabShape: 'walls' })), C('Прямоугольником', has('slab') && s.slabShape === 'solid', () => lay({ wallKind: 'slab', slabShape: 'solid' })), C('Свес с одной стороны', has('slab') && s.slabSides !== 'all', () => lay({ wallKind: 'slab', slabSides: 'one' })), C('Свес со всех сторон', has('slab') && s.slabSides === 'all', () => lay({ wallKind: 'slab', slabSides: 'all' })), C('Скруглить все углы', has('slab') && s.slabRoundSides !== 'one', () => lay({ wallKind: 'slab', slabRoundSides: 'all' })), C('Скруглить угол касанием', has('slab') && s.slabRoundSides === 'one', () => lay({ wallKind: 'slab', slabRoundSides: 'one' }))], null, K('slab', 'Перекрытие')), K('upstand', 'Парапет')], null, C('', has('belt', 'studs', 'slab', 'upstand'))),
        del(),
      ];
    }
    if (t === 'form' || t === 'rebar') {
      const b = t === 'form' ? app.formTool : app.rebarTool;
      const modes = t === 'form'
        ? [['outline', 'По контуру'], ['board', 'Доска'], ['strip', 'Распалубить'], ['delete', 'Удалить']]
        : [['cage', 'Каркас'], ['bar', 'Пруток'], ['mesh', 'Сетка'], ['delete', 'Удалить']];
      return modes.map(([k, l]) => C(l, b.mode === k, () => b.setMode(k), k === 'delete' ? 'warn' : ''));
    }
    if (t === 'disaster') {
      const dt = app.disasterTool, s = app.settings, set = (o) => { Object.assign(s, o); app.applySettings(); app.ui.refresh(); };
      return [
        ...Object.entries(CATS).map(([k, K]) => C(`${K.icon} ${K.name}`, dt.kind === k, () => set({ catKind: k }))),
        // (the mistakes of the build: what they do to the house over the years — a time-lapse)
        ...Object.entries(MISTAKES).map(([k, K]) => C(`${K.icon} ${K.name}`, dt.kind === k, () => set({ catKind: k }))),
        ...(dt.isMistake ? [C('Рентген', s.mXray !== false, () => { set({ mXray: s.mXray === false }); })] : []),
        C(dt.running ? '■ Идёт…' : '▶ Запустить', dt.running, () => { dt.run().then(() => app.ui.refresh()); }, 'next'),
        C('↺ Вернуть как было', false, () => { dt.reset(); app.ui.refresh(); }, 'warn'),
      ];
    }
    if (t === 'machine') {
      const s = app.settings, mt = app.machineTool, set = (o) => { if (mt.driving) mt.exit(); Object.assign(s, o); app.applySettings(); app.ui.refresh(); };
      return [
        C('Погрузчик в самосвал', !mt.driving && mt.mode === 'area', () => set({ machineMode: 'area' })),
        C('Сесть в погрузчик', mt.driving && mt.drv === 'loader', () => { if (mt.driving) mt.exit(); mt.enter('loader'); }),
        C('Сесть в самосвал', mt.driving && mt.drv === 'truck', () => { if (mt.driving) mt.exit(); mt.enter('truck'); }),
        C('Сесть в экскаватор', mt.driving && mt.drv === 'excavator', () => { if (mt.driving) mt.exit(); mt.enter('excavator'); }),
      ];
    }
    return [];
  }

  // the choices marked `PK` (458: the sizes of the screw piles, the bottom beams, the openings of the timber walls — only these, the owner) as sliders: [{ title, list, at }]
  picks(list) {
    const rows = [], done = new Set();
    for (const c of list) if (c.pick && !c.hidden && !done.has(c.pick)) { done.add(c.pick); const L = list.filter((q) => q.pick === c.pick), at = L.findIndex((q) => q.on); rows.push({ title: c.pick, list: L, at }); if (at >= 0 && L[at].kids) rows.push(...this.picks(L[at].kids)); }
    return rows;
  }
  // the choices with a picture (`pic`: windows, doors, garage doors) — cards, all seen at once; the sliders «‹ ——o—— ›»: the name while it is dragged, chosen when let go (or by an arrow; a tap on it takes what it stands at)
  renderPicks() {
    const show = this.navLevel === 'chips' || (this.app.settings.quiet && this.fanOpen), el = $('picks'), rows = this._picks = show ? this.picks(this.navNodes().list) : [], cards = show ? this.navNodes().list.filter((c) => c.pic && !c.hidden) : [], key = JSON.stringify([rows.map((r) => [r.title, r.list.length]), cards.map((c) => c.label)]);
    const put = (i, q) => { const r = this._picks[i], o = r?.list[q], w = el.children[i]; if (!w) return; w.classList.toggle('none', !o); w.querySelector('output').textContent = o ? o.label.replace(/^[◼▦◐] /, '') : '—'; const b = w.querySelector('i'); b.hidden = !o?.sw; if (o?.sw) b.style.background = o.sw; };
    if (key !== this._pickKey) {
      this._pickKey = key; el.innerHTML = ''; el.hidden = !rows.length && !cards.length;
      const take = (i, q) => { const r = this._picks[i], o = r?.list[Math.max(0, Math.min(r.list.length - 1, q))]; if (!o) return; this.app.sfx?.play?.('tap', { vol: 0.35 }); if (!o.on) o.fn?.(); this.refresh(); };
      rows.forEach((r, i) => {
        const w = document.createElement('div'); w.className = 'pick'; w.innerHTML = `<div><span></span><b><i hidden></i><output></output></b></div><div><button aria-label="‹">‹</button><input type="range" min="0" max="${r.list.length - 1}" step="1"><button aria-label="›">›</button></div>`; w.querySelector('span').textContent = r.title; el.append(w);
        const s = w.querySelector('input'), [a, b] = w.querySelectorAll('button'); s.setAttribute('aria-label', r.title);
        s.addEventListener('input', () => { s._drag = true; put(i, +s.value); }); s.addEventListener('change', () => { s._drag = false; s._t = performance.now(); take(i, +s.value); });
        s.addEventListener('click', () => { if (performance.now() - (s._t || -1e4) > 400) take(i, +s.value); });
        for (const [q, d] of [[a, -1], [b, 1]]) q.addEventListener('click', () => { const at = this._picks[i].at; take(i, at < 0 ? 0 : at + d); });
      });
    }
    this._cards = cards;
    if (cards.length && !el.querySelector('.cards')) {
      const w = document.createElement('div'); w.className = 'cards'; el.append(w);
      cards.forEach((c, i) => { const b = document.createElement('button'), im = new Image(), t = document.createElement('span'); im.src = `assets/openings/${c.pic}.webp`; im.alt = ''; t.textContent = c.label.replace(/^\d+ · /, ''); b.append(im, t); b.addEventListener('click', () => { this.app.sfx?.play?.('tap', { vol: 0.35 }); this._cards[i]?.fn?.(); if (this.fanOpen) this.fan(false); this.refresh(); }); w.append(b); });
    }
    cards.forEach((c, i) => { const b = el.querySelector('.cards').children[i]; b.classList.toggle('on', !!c.on); b.setAttribute('aria-pressed', !!c.on); });
    rows.forEach((r, i) => { const s = el.children[i].querySelector('input'); if (s._drag) return; if (+s.value !== Math.max(0, r.at)) s.value = Math.max(0, r.at); put(i, r.at); });
    $('ui').style.setProperty('--picks', !el.hidden ? `${el.offsetHeight + 8}px` : '0px');
  }


  renderChips() {
    this.renderPicks();
    const show = this.navLevel === 'chips' || (this.app.settings.quiet && this.fanOpen);
    const { list, crumbs } = show ? this.navNodes() : { list: [], crumbs: [] };
    const key = JSON.stringify([show, crumbs, list.map((c) => [c.label, c.on, c.cls, !!c.kids])]);
    if (key === this._chipKey) return;
    const keepScroll = $('subbar').scrollLeft;
    this._chipKey = key;
    const bar = $('subbar');
    bar.innerHTML = ''; this._rowScroll = keepScroll;
    if (!show) return;
    const add = (label, cls, fn) => { const b = document.createElement('button'); b.className = `chip-btn ${cls}`; b.textContent = label; if (fn) b.addEventListener('click', (ev) => { this.app.sfx?.play?.('tap', { vol: 0.35 }); fn(ev); }); bar.appendChild(b); return b; };
    add('‹', 'back', () => this.navBack());
    // (only what is in the tab: no names of the tabs before it)
    for (const c of list) {
      if (c.hidden || c.pick || c.pic) continue;
      add(c.label + (c.kids ? ' ›' : ''), `${c.on ? 'on' : ''} ${c.cls || ''} ${c.kids ? 'group' : ''}`, () => {
        c.fn?.();
        if (c.kids) this.navPath.push(c.id);
        else if (this.fanOpen) this.fan(false);
        this.refresh();
      });
    }
    // (the same row again — a chip in it touched: it stays scrolled where it was; another row: from its start)
    const rowKey = JSON.stringify([this.app.tool, this.virt?.id, this.navPath]);
    if (rowKey === this._rowKey) bar.scrollLeft = this._rowScroll || 0; else bar.scrollLeft = 0;
    this._rowKey = rowKey;
    if (!bar._kept) { bar._kept = true; bar.addEventListener('scroll', () => { this._rowScroll = bar.scrollLeft; }, { passive: true }); }
    this._rowScroll = bar.scrollLeft;
  }

  // sliders for the selected outline (depth, trench width)
  renderParams() {
    const app = this.app, el = $('params');
    if (this._catSlider(el)) return;
    if (this._fenceSlider(el)) return;
    if (this._pathSliders(el)) return;
    if (this._colSliders(el)) return;
    if (this._stairSliders(el)) return;
    if (this._slabSlider(el)) return;
    if (this._upSlider(el)) return;
    const o = app.tool === 'mark' ? app.markTool.rec : null;
    el.hidden = !o;
    if (!o) { this._paramKey = null; return; }
    const key = `${o.id}:${o.kind}`;
    if (key !== this._paramKey) {
      this._paramKey = key;
      el.innerHTML = `<div class="ttl">${o.kind === 'rect' ? 'Котлован' : 'Траншея'} #${o.id}</div>
        <label>Глубина <output id="p-depth"></output><input id="p-depth-r" type="range" min="4" max="235" step="1"></label>
        ${o.kind === 'trench' ? '<label>Ширина <output id="p-width"></output><input id="p-width-r" type="range" min="20" max="80" step="1"></label>' : ''}`;
      const d = $('p-depth-r');
      d.addEventListener('input', () => app.markTool.edit({ depth: +d.value }, false));
      d.addEventListener('change', () => app.markTool.edit({ depth: +d.value }, true));
      const w = $('p-width-r');
      if (w) {
        w.addEventListener('input', () => app.markTool.edit({ width: +w.value / 1000 }, false));
        w.addEventListener('change', () => app.markTool.edit({ width: +w.value / 1000 }, true));
      }
    }
    const d = $('p-depth-r');
    if (document.activeElement !== d) d.value = o.depth;
    $('p-depth').textContent = `${real(o.depth).toFixed(0)} см`;   // (the real depth only: the model's own millimetres meant nothing to the owner — «19 mm · 20 cm»)
    const w = $('p-width-r');
    if (w) { if (document.activeElement !== w) w.value = Math.round(o.width * 1000); $('p-width').textContent = `${(o.width * MODEL_SCALE * 100).toFixed(0)} см`; }
  }

  // «Монолит → Перекрытие»: the overhang past the walls' outer faces (0 — flush; under 1 m a «свес», longer — a cantilever)
  _slabSlider(el) {
    const app = this.app, on = app.tool === 'wall' && app.settings.wallKind === 'slab' && this.navLevel === 'chips' && this.navPath.includes('slab');
    if (!on) { if (this._paramKey === 'slab') { this._paramKey = null; el.hidden = true; } return false; }
    const en = LANG === 'en', out = (v) => (v ? (v < 1000 ? `${v} ${en ? 'mm' : 'мм'}` : `${(v / 1000).toFixed(2).replace(/0$/, '').replace('.', en ? '.' : ',')} ${en ? 'm' : 'м'}`) : (en ? '0 — flush with the walls' : '0 — заподлицо со стенами'));
    const outR = (v) => (v ? `R ${(v / 1000).toFixed(1).replace('.', en ? '.' : ',')} ${en ? 'm' : 'м'}` : (en ? '0 — square corners' : '0 — прямые углы'));
    el.hidden = false;
    if (this._paramKey !== 'slab') {
      this._paramKey = 'slab';
      // (and the corners' radius — the owner, 2026-12-06: the curved villas; 0 — square)
      el.innerHTML = `<label data-notr><span>${en ? 'Overhang' : 'Свес'}</span> <output id="p-sc"></output><input id="p-sc-r" type="range" min="0" max="3500" step="50"></label>`
        + `<label data-notr><span>${en ? 'Corner radius' : 'Скругление углов'}</span> <output id="p-sr"></output><input id="p-sr-r" type="range" min="0" max="4000" step="100"></label>`
        + `<label data-notr><span>${en ? 'Slab thickness' : 'Толщина плиты'}</span> <output id="p-sh"></output><input id="p-sh-r" type="range" min="160" max="300" step="10"></label>`;
      const hr = $('p-sh-r');
      hr.addEventListener('input', () => { app.settings.slabH = +hr.value; $('p-sh').textContent = `${hr.value} ${en ? 'mm' : 'мм'}`; });
      hr.addEventListener('change', () => { app.settings.slabH = +hr.value; app.applySettings?.(); this.refresh(); });
      const rr = $('p-sr-r');
      rr.addEventListener('input', () => { app.settings.slabRound = +rr.value; $('p-sr').textContent = outR(+rr.value); });
      rr.addEventListener('change', () => { app.settings.slabRound = +rr.value; app.applySettings?.(); this.refresh(); });
      const r = $('p-sc-r');
      r.addEventListener('input', () => { app.settings.slabCant = +r.value; $('p-sc').textContent = out(+r.value); });
      r.addEventListener('change', () => { app.settings.slabCant = +r.value; app.applySettings?.(); this.refresh(); });
    }
    const r = $('p-sc-r'), v = app.settings.slabCant || 0;
    if (document.activeElement !== r && +r.value !== v) r.value = v;
    $('p-sc').textContent = out(v);
    const rr = $('p-sr-r'), w = app.settings.slabRound || 0;
    if (document.activeElement !== rr && +rr.value !== w) rr.value = w;
    $('p-sr').textContent = outR(w);
    const hr = $('p-sh-r'), hv = app.settings.slabH || 200;
    if (document.activeElement !== hr && +hr.value !== hv) hr.value = hv;
    $('p-sh').textContent = `${hv} ${en ? 'mm' : 'мм'}`;
    return true;
  }

  // «Монолит → Парапет»: its height over the slab, 300–1100 (600 by default — a flat roof's: the realist 384)
  _upSlider(el) {
    const app = this.app, on = app.tool === 'wall' && app.settings.wallKind === 'upstand';
    if (!on) { if (this._paramKey === 'up') { this._paramKey = null; el.hidden = true; } return false; }
    const en = LANG === 'en', out = (v) => `${v} ${en ? 'mm' : 'мм'}`;
    el.hidden = false;
    if (this._paramKey !== 'up') {
      this._paramKey = 'up';
      el.innerHTML = `<label data-notr><span>${en ? 'Parapet height' : 'Высота парапета'}</span> <output id="p-up"></output><input id="p-up-r" type="range" min="300" max="1100" step="50"></label>`;
      const r = $('p-up-r');
      r.addEventListener('input', () => { app.settings.upstandH = +r.value; $('p-up').textContent = out(+r.value); });
      r.addEventListener('change', () => { app.settings.upstandH = +r.value; app.applySettings?.(); this.refresh(); });
    }
    const r = $('p-up-r'), v = app.settings.upstandH || 600;
    if (document.activeElement !== r && +r.value !== v) r.value = v;
    $('p-up').textContent = out(v);
    return true;
  }

  // «Лестница → Бетонная → Размеры»: the rise, the going, the width, the waist (and the storey's height for a stair with no slab over it)
  _stairSliders(el) {
    const app = this.app, sw = app.wallTool?.stair, on = app.tool === 'wall' && sw && app.settings.wallKind === 'stair' && sw.kind === 'conc' && this.navLevel === 'chips' && this.navPath.includes('stsize');
    if (!on) { if (this._paramKey === 'stair') { this._paramKey = null; el.hidden = true; } return false; }
    const en = LANG === 'en', mm = en ? 'mm' : 'мм';
    const specs = [
      // (the rise, the going, the width — no sliders: auto from the storey and the well, the owner 2026-12-12)
      { k: 'stairT', t: en ? 'Waist' : 'Толщина марша', min: 120, max: 220, step: 10, v: () => sw.waist, out: (v) => `${v} ${mm}` },
      { k: 'stairH', t: en ? 'Storey (no slab over)' : 'Этаж (без плиты над)', min: 2400, max: 3600, step: 50, v: () => sw.height, out: (v) => `${v} ${mm}` },
    ];
    el.hidden = false;
    if (this._paramKey !== 'stair') {
      this._paramKey = 'stair';
      el.innerHTML = specs.map((q, i) => `<label data-notr><span>${q.t}</span> <output id="p-s${i}"></output><input id="p-s${i}-r" type="range" min="${q.min}" max="${q.max}" step="${q.step}"></label>`).join('');
      specs.forEach((q, i) => {
        const r = $(`p-s${i}-r`);
        r.addEventListener('input', () => { app.settings[q.k] = +r.value; $(`p-s${i}`).textContent = q.out(+r.value); });
        r.addEventListener('change', () => { app.settings[q.k] = +r.value; app.applySettings?.(); this.refresh(); });
      });
    }
    specs.forEach((q, i) => { const r = $(`p-s${i}-r`); if (document.activeElement !== r && +r.value !== q.v()) r.value = q.v(); $(`p-s${i}`).textContent = q.out(q.v()); });
    return true;
  }

  // «Колонны и сваи → Размеры»: the sliders — the section, the height (courses), the slope, its side —
  // set to the picked column's sizes; moved: it is shown so at once, let go: saved (while it has no concrete)
  _colSliders(el) {
    const app = this.app, cw = app.wallTool?.col, on = app.tool === 'column' && cw && this.navLevel === 'chips' && this.navPath.includes('csize');
    if (!on) { if (this._paramKey?.startsWith?.('col')) { this._paramKey = null; el.hidden = true; } return false; }
    const en = LANG === 'en', T = COL_TYPES[cw.type], mm = en ? 'mm' : 'мм', dir = (d) => (DIRS.find(([v]) => v === d) || DIRS[0])[1];
    const specs = [
      { k: 'colA', t: cw.type === 'sq' ? (en ? 'Section' : 'Сечение') : (en ? 'Diameter' : 'Диаметр'), min: T.min, max: T.max, step: 10, v: () => cw.a, out: (v) => (cw.type === 'sq' ? `${v} × ${v} ${mm}` : `Ø ${v} ${mm}`) },
      { k: 'colN', t: en ? 'Height, courses' : 'Высота, рядов', min: cw.type === 'pile' ? 1 : minCourses(cw.course), max: 60, step: 1, v: () => cw.n, out: (v) => `${v} → ${courseH(cw.course, v)} ${mm}` },
      { k: 'colTilt', t: en ? 'Tilt' : 'Наклон', min: 0, max: 40, step: 1, v: () => cw.tiltDeg, out: (v) => (v ? `${v}°` : (en ? 'upright' : 'вертикально')) },
      { k: 'colDir', t: en ? 'Side of the tilt' : 'Сторона наклона', min: 0, max: 315, step: 45, v: () => cw.dirDeg, out: (v) => `${dir(v)} ${v}°` },
    ];
    el.hidden = false;
    const key = 'col' + cw.type;
    if (this._paramKey !== key) {
      this._paramKey = key;
      el.innerHTML = specs.map((q, i) => `<label data-notr><span>${q.t}</span> <output id="p-c${i}"></output><input id="p-c${i}-r" type="range" min="${q.min}" max="${q.max}" step="${q.step}"></label>`).join('');
      specs.forEach((q, i) => {
        const r = $(`p-c${i}-r`);
        r.addEventListener('input', () => { app.settings[q.k] = +r.value; $(`p-c${i}`).textContent = q.out(+r.value); cw.preview(); });
        r.addEventListener('change', () => { app.settings[q.k] = +r.value; cw.restyle(); app.applySettings?.(); this.refresh(); });
      });
    }
    specs.forEach((q, i) => { const r = $(`p-c${i}-r`); if (document.activeElement !== r && +r.value !== q.v()) r.value = q.v(); $(`p-c${i}`).textContent = q.out(q.v()); });
    return true;
  }

  // «Забор»: a slider for the stage open — the pegs' spacing (1 … 5 m), the post's size (40 … 100), the
  // rail's length (1 … 6 m); true when it is shown
  // «Дорожка → Разметка»: the width and (rounded corners) the radius; the path set out last takes them
  // while its trough is not dug
  _pathSliders(el) {
    const app = this.app, pw = app.wallTool?.land?.pw, on = app.tool === 'wall' && app.wallTool.mode === 'lay' && app.settings.wallKind === 'land' && app.wallTool.land.what === 'path' && pw && pw.L === 'set';
    if (!on) { if (this._paramKey?.startsWith?.('path')) { this._paramKey = null; el.hidden = true; } return false; }
    const en = LANG === 'en', m = en ? 'm' : 'м', dec = (t) => (en ? t : t.replace('.', ','));
    const apply = () => pw.restyle();
    const specs = [{ k: 'pathW', t: en ? 'Width' : 'Ширина', min: 500, max: 3000, step: 100, v: () => pw.W, out: (v) => dec(`${(v / 1000).toFixed(1)} ${m}`) }];
    if (pw.roundOn) specs.push({ k: 'pathR', t: en ? 'Corner radius' : 'Радиус углов', min: 300, max: 5000, step: 100, v: () => pw.R, out: (v) => dec(`${(v / 1000).toFixed(1)} ${m}`) });
    el.hidden = false;
    const key = 'path' + specs.length;
    if (this._paramKey !== key) {
      this._paramKey = key;
      el.innerHTML = specs.map((q, i) => `<label data-notr><span>${q.t}</span> <output id="p-p${i}"></output><input id="p-p${i}-r" type="range" min="${q.min}" max="${q.max}" step="${q.step}"></label>`).join('');
      specs.forEach((q, i) => {
        const r = $(`p-p${i}-r`);
        r.addEventListener('input', () => { app.settings[q.k] = +r.value; $(`p-p${i}`).textContent = q.out(+r.value); });
        r.addEventListener('change', () => { app.settings[q.k] = +r.value; apply(); app.applySettings?.(); this.refresh(); });
      });
    }
    specs.forEach((q, i) => { const r = $(`p-p${i}-r`); if (document.activeElement !== r && +r.value !== q.v()) r.value = q.v(); $(`p-p${i}`).textContent = q.out(q.v()); });
    return true;
  }

  // «Катаклизмы»: the power, shown in the catastrophe's own units
  _catSlider(el) {
    const app = this.app, on = app.tool === 'disaster' && this.navLevel === 'chips';
    if (!on) { if (this._paramKey?.startsWith?.('cat')) { this._paramKey = null; el.hidden = true; } return false; }
    const dt = app.disasterTool, en = LANG === 'en', K = CATS[dt.kind], key = 'cat' + dt.kind;
    el.hidden = false;
    if (!K) {
      // (a mistake: how many years the time-lapse runs)
      if (this._paramKey !== key) {
        this._paramKey = key;
        el.innerHTML = `<label data-notr><span>${en ? 'Years' : 'Лет'}</span> <output id="p-cat"></output><input id="p-cat-r" type="range" min="2" max="20" step="1"></label>`;
        const r = $('p-cat-r'), show = () => { $('p-cat').textContent = String(r.value); };
        r.addEventListener('input', () => { app.settings.misYears = +r.value; show(); });
        r.addEventListener('change', () => { app.settings.misYears = +r.value; app.applySettings?.(); show(); });
        r.value = dt.years; show();
      }
      return true;
    }
    if (this._paramKey !== key) {
      this._paramKey = key;
      el.innerHTML = `<label data-notr><span>${en ? 'Power' : 'Мощность'} · ${en ? K.en : K.name}</span> <output id="p-cat"></output><input id="p-cat-r" type="range" min="1" max="10" step="1"></label>`;
      const r = $('p-cat-r'), show = () => { $('p-cat').textContent = K.unit(+r.value, en); };
      r.addEventListener('input', () => { app.settings.catPower = +r.value; show(); });
      r.addEventListener('change', () => { app.settings.catPower = +r.value; app.applySettings?.(); show(); });
      r.value = dt.power; show();
    }
    return true;
  }
  _fenceSlider(el) {
    const app = this.app, fw = app.wallTool?.fence, on = app.tool === 'wall' && app.wallTool.mode === 'lay' && app.settings.wallKind === 'fence' && fw && ['line', 'posts', 'rails'].includes(fw.L);
    if (!on) { if (this._paramKey?.startsWith?.('f2')) { this._paramKey = null; el.hidden = true; } return false; }
    const L = fw.L, key = 'f2' + L + fw.postSh, en = LANG === 'en', m = en ? 'm' : 'м', mm = en ? 'mm' : 'мм', dec = (t) => t.replace(en ? /,/g : /\./g, en ? '.' : ',');
    const specs = {
      line: [{ t: en ? 'Between the posts' : 'Между столбами', min: 1000, max: 5000, step: 100, v: () => fw.step, set: (v, done) => { if (done) fw.setStep(v); else app.settings.fenceStep = v; }, out: (v) => `${(v / 1000).toFixed(1)} ${m}` }],
      posts: [
        { t: fw.postSh === 'rd' ? (en ? 'Post diameter' : 'Диаметр столба') : (en ? 'Post section' : 'Сечение столба'), min: 40, max: 100, step: 10, v: () => fw.postA, set: (v) => { app.settings.postA = v; }, out: (v) => (fw.postSh === 'rd' ? `Ø ${v} ${mm}` : `${v} × ${v} ${mm}`) },
        // (the height counts from the ground: what stands out of it; the pipe is 0,9 m longer — that goes in the hole)
        { t: en ? 'Height above the ground' : 'Высота над землёй', min: 1000, max: 3000, step: 100, v: () => fw.H, set: (v) => { app.settings.postH = v; }, out: (v) => `${(v / 1000).toFixed(1)} ${m} · ${en ? 'pipe' : 'труба'} ${((v + 900) / 1000).toFixed(1)} ${m}` },
      ],
      rails: [{ t: en ? 'Rail length' : 'Длина прожилины', min: 1000, max: 6000, step: 500, v: () => fw.railL, set: (v) => { app.settings.railL = v; }, out: (v) => `${(v / 1000).toFixed(1)} ${m}` }],
    }[L];
    el.hidden = false;
    if (this._paramKey !== key) {
      this._paramKey = key;
      el.innerHTML = specs.map((q, i) => `<label data-notr><span>${q.t}</span> <output id="p-f2${i}"></output><input id="p-f2${i}-r" type="range" min="${q.min}" max="${q.max}" step="${q.step}"></label>`).join('');
      specs.forEach((q, i) => {
        const r = $(`p-f2${i}-r`), show = () => { $(`p-f2${i}`).textContent = dec(q.out(+r.value)); };
        r.addEventListener('input', () => { q.set(+r.value, false); show(); });
        r.addEventListener('change', () => { q.set(+r.value, true); show(); app.applySettings?.(); this.refresh(); });
        r.value = q.v(); show();
      });
    }
    specs.forEach((q, i) => { const r = $(`p-f2${i}-r`); if (document.activeElement !== r && +r.value !== q.v()) { r.value = q.v(); $(`p-f2${i}`).textContent = dec(q.out(q.v())); } });
    return true;
  }

  refresh() {
    const app = this.app;
    document.querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('active', b.dataset.tool === app.tool));
    $('btn-level').classList.toggle('on', !!app.settings.level);
    $('btn-cam').classList.toggle('on', app.tool === 'camera');
    $('btn-undo').disabled = !app.journal.canUndo && !app.busy();
    $('btn-redo').disabled = !app.journal.canRedo;
    let hint = '';
    const t = app.tool;
    if (t === 'camera') hint = HINTS.camera;
    if (t === 'shovel') {
      const st = app.shovelTool.state;
      hint = st === 'loaded' || st === 'aim' ? HINTS.loaded : st === 'idle' ? HINTS.shovel : '';
    }
    if (t === 'rake') hint = app.rakeTool.busy ? '' : HINTS.rake;
    const mt = app.materialTools?.[t];
    if (mt) hint = mt.busy ? '' : app.settings.matMode === 'bucket' ? HINTS.bucket(mt.name) : HINTS.deliver(mt.name, app.settings.delivery);
    if (app.concreteTools?.[t]) hint = app.concreteTools[t].busy ? '' : HINTS[t];
    if (t === 'mark') hint = HINTS.mark[app.markTool.mode];
    if (t === 'form') hint = HINTS.form[app.formTool.mode];
    if (t === 'rebar') hint = HINTS.rebar[app.rebarTool.mode];
    if (t === 'sill') hint = app.physJob ? '' : app.sillTool.status();
    if (t === 'logs') hint = app.physJob ? '' : app.logTool.status();
    if (t === 'spile') hint = app.spileTool.drag || app.physJob ? '' : app.spileTool.status();
    if (t === 'column') hint = app.wallTool.col.drag || app.physJob ? '' : app.wallTool.col.status();
    app.wallTool?.syncTray();
    if (t === 'wall') hint = app.wallTool.mode === 'opening' && app.settings.wallKind === 'stair' ? 'Проём под лестницу: на фанере опалубки перекрытия (до бетона) проведите пальцем от угла до угла проёма' : app.wallTool.mode === 'lay' ? (app.wallTool.status() || HINTS.wall.lay) : app.wallTool.busy || app.physJob ? '' : HINTS.wall[app.wallTool.mode];
    if (t === 'machine') hint = app.machineTool.busy() || app.machineTool.driving ? '' : app.machineTool.loader?.loaded ? (app.machineTool.mode === 'area' ? HINTS.area : app.settings.machineMode === 'haul' ? HINTS.haul : HINTS.machine) : 'Погрузчик заезжает на участок…';
    if (this._hint !== hint) { $('hint').textContent = hint; this._hint = hint; }
    this.renderGroups();
    this.renderChips();
    this.renderMachineControls();
    this.renderParams();
    this.renderFan();
    // quiet mode: an unfinished trench keeps its «Готово» visible
    $('ui').classList.toggle('pending-trench', !!app.markTool.trench);
  }

  setSaveState(s) {
    const i = $('st-save');
    i.classList.toggle('pending', s !== 'saved');
    $('st-save-text').textContent = s === 'saved' ? 'сохранено' : s === 'error' ? 'ошибка сохранения' : 'сохраняю…';
  }

  showMeasure(text) {
    const el = $('measure');
    el.hidden = false;
    el.textContent = text;
  }

  moveMeasure(x, y) {
    const el = $('measure');
    if (el.hidden) return;
    // keep the label on screen (it sits above the finger, centred)
    const half = el.offsetWidth / 2 + 8;
    el.style.left = `${Math.min(window.innerWidth - half, Math.max(half, x))}px`;
    el.style.top = `${Math.max(el.offsetHeight * 1.4 + 8, y - 30)}px`;
  }

  hideMeasure() { $('measure').hidden = true; }

  tick(dt) {
    this.statT += dt;
    if (this.statT < 0.3) return;
    this.statT = 0;
    const app = this.app;
    // (counted over the whole ground — a million cells — only when it changed or another outline is chosen;
    // a text written only when it changed: by the clock it was half the CPU of a phone at rest)
    const outs0 = app.objects.all('outline'), o0 = (app.markTool.selected && app.objects.get(app.markTool.selected)) || outs0[0];
    const key = `${app.terrain.rev}|${o0?.id}|${o0?.depth}|${o0?.kind}|${LANG}`;
    if (key === this._statKey) { this.refresh(); return; }
    this._statKey = key; this.matT = 0;
    // sand / crushed stone lying on the plot (real m³)
    if ((this.matT = (this.matT || 0) + 1) % 3 === 1) {
      const v = app.terrain.materialVolumes().map((x) => x * MODEL_SCALE ** 3);
      const short = ['', 'песок', 'щ. 5–20', 'щ. 20–40', 'чернозём'];
      const parts = MATERIALS.map((m, k) => (k && v[k] > 0.005 ? `${short[k]} ${v[k].toFixed(2).replace('.', ',')}` : '')).filter(Boolean);
      $('st-mat-row').hidden = !parts.length;
      $('st-mat').textContent = parts.join(' · ') + (parts.length ? ' м³' : '');
      const c = app.terrain.concVolume() * MODEL_SCALE ** 3;
      $('st-conc-row').hidden = c < 0.005;
      $('st-conc').textContent = `${c.toFixed(2).replace('.', ',')} м³`;
    }
    const v = app.terrain.excavatedVolume();
    $('st-vol').textContent = `${(v * 1e6).toFixed(1)} см³ · ${(v * MODEL_SCALE ** 3).toFixed(2)} м³`;
    // depth of the selected outline (or the first one)
    const outs = app.objects.all('outline');
    const o = (app.markTool.selected && app.objects.get(app.markTool.selected)) || outs[0];
    if (o) {
      const d = app.terrain.regionDepth(bbox(o), (x, z) => contains(o, x, z)).meanDepth * 1000;
      $('st-depth-label').textContent = o.kind === 'rect' ? 'Глубина котлована' : 'Глубина траншеи';
      $('st-depth').textContent = `${d.toFixed(1)} / ${o.depth} мм`;
    } else {
      $('st-depth-label').textContent = 'Разметки нет';
      $('st-depth').textContent = '—';
    }
    this.refresh();
  }
}
