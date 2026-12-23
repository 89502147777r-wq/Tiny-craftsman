import { MODEL_SCALE, TRAY } from '../config.js';
import { lengthMm, pointAtS } from '../world/fence.js';
import { bays2 } from '../world/fence2.js';
import { leftOf } from '../world/blind.js';
import { uStrength } from '../tools/lintels.js';
import { check as houseCheck } from './levelChecks.js';
import { GATE } from '../world/street.js';
import { PRICE } from './budget.js';
import { clientHouse } from './clientHouse.js';

// Short jobs for the neighbours, 5–10 minutes each, between the houses of the career (the owner, 2026-12-22: «параллельно гаражи, ещё что-то»):
// a fence with a wicket, a blind area round a house, a garage's top. The client gives money for the materials beforehand (the job's
// budget) and pays for the work when it is taken over; what is left of the materials' money is the player's too, a mistake takes a fifth
// off the pay. The stages, the rules, the estimates — the foreman's. Each kind has a bigger one next time (lv 1, 2, 3; then the third again).
const M = 1 / MODEL_SCALE;
export const JOB_SLOT = 'j1', JOB_KINDS = ['fence', 'blind', 'garage'];
const FILL = { prof: [['профлист', 'profiled sheet'], PRICE.fence.fill.prof], picket: [['евроштакетник', 'metal pickets'], PRICE.fence.fill.picket] };
export const FRONT = -(TRAY.innerZ / 2) + 1.2 * M;   // the client's front line (the street's side)

const T = {
  // (each from the neighbour's fence at the side, −17,6: the first ends before the drive, the longer ones cross it — a pair of leaves for the car)
  fence: [{ len: 13.5, cx: -10.85, fill: 'prof', pay: 900 }, { len: 21, cx: -7.1, fill: 'picket', drive: true, pay: 1300 }, { len: 26, cx: -4.6, fill: 'prof', drive: true, pay: 1600 }],
  blind: [{ size: [8, 6], pay: 1200 }, { size: [10, 7], pay: 1400 }, { size: [11, 8], pay: 1600 }],
  garage: [{ size: [4, 6], gate: 2500, pay: 1700 }, { size: [4.6, 6.4], gate: 2500, pay: 1950 }, { size: [5.2, 7], gate: 2500, pay: 2200 }],
};
// the materials at the game's prices (USD)
function cost(kind, q) {
  if (kind === 'fence') { const n = (q.len - 1 - (q.drive ? 3.5 : 0)) / 2.5; return PRICE.fence.gate.wicket + (q.drive ? PRICE.fence.gate.swing + 30 : 0) + (n + 2) * 29.5 + n * (22.5 + 4.5 * FILL[q.fill][1]); }
  const [a, b] = q.size; if (kind === 'blind') return (2 * (a + b + 0.1) + 4) * 32.5;
  return 1600 + 530 + (a + b) * 32 + (a + 1) * (b + 1) * 49.5 + 24 * Math.sqrt((a + 1) * (b + 1)) * 2;
}
const ru = (v) => String(v).replace('.', ',');
const round = (v, k) => Math.round(v / k) * k;
export function jobOf(j) {
  const kind = T[j?.kind] ? j.kind : 'fence', lv = Math.max(1, Math.min(3, j?.lv || 1)), q = T[kind][lv - 1], est = cost(kind, q), S = STAGES[kind](q, lv);
  const what = { fence: () => [`Забор ${ru(q.len)} м, ${FILL[q.fill][0][0]}, ${q.drive ? 'ворота и калитка' : 'калитка'}`, `A ${q.len} m fence, ${FILL[q.fill][0][1]}, ${q.drive ? 'a gate and a wicket' : 'a wicket'}`], blind: () => [`Отмостка вокруг дома ${q.size[1]} × ${q.size[0]} м`, `A blind area round a ${q.size[1]} × ${q.size[0]} m house`], garage: () => [`Гараж ${ru(q.size[0])} × ${ru(q.size[1])} м: крыша и ворота`, `A ${q.size[0]} × ${q.size[1]} m garage: the roof and the gate`] }[kind]();
  return { job: kind, lv, q, id: JOB_SLOT, place: 'street', what, pay: q.pay, est: round(est, 10), advance: round(est * 1.25, 50), plan: round(est * 1.12, 50), stages: S, rules: S.flatMap((s) => s[4]) };
}
export const JOB_NAMES = { fence: ['Забор', 'Fence'], blind: ['Отмостка', 'Blind area'], garage: ['Гараж', 'Garage'] };

const STAGES = {
  fence: (q, lv) => [
    ['line', ['Шнур и колышки', 'String and pegs'], [`Натяните шнур между оранжевыми метками вдоль улицы, ${ru(q.len)} м. Колышки через 2,5 м, последний пролёт 1 м — под калитку.${q.drive ? ' У въезда сдвиньте колышек на метр: пролёт 3,5 м под ворота.' : ''}`, `Pull the string along the street between the orange marks, ${q.len} m. Pegs every 2.5 m, the last bay of 1 m is for the wicket.${q.drive ? ' At the drive move a peg by a metre: a bay of 3.5 m for the gate.' : ''}`], 'fenceG', ['span']],
    ['posts', ['Ямы и столбы', 'Holes and posts'], lv > 1 ? ['Коснитесь каждого колышка: яма 1 м. Столбы 60 × 60, у ворот и калитки 80 × 80.', 'Tap every peg: a hole 1 m deep. Posts of 60 × 60, 80 × 80 at the gate and the wicket.'] : ['Коснитесь каждого колышка: яма 1 м. Потом столб 60 × 60 в каждую.', 'Tap every peg: a hole 1 m deep. Then a 60 × 60 post in each.'], 'fenceG', lv > 1 ? ['thin', 'hinge'] : ['thin']],
    ['conc', ['Бетон в ямы', 'Concrete in the holes'], ['Залейте каждую яму доверху: шланг или ведро. На стройке бетон держат 2–3 дня, потом варят.', 'Fill every hole to the top: the hose or the bucket. On a real site it sets for 2–3 days before the welding.'], 'concrete', []],
    ['fill', ['Прожилины и лист', 'Rails and infill'], [`Приварите прожилины в два ряда, на них саморезами ${FILL[q.fill][0][0]}. ${q.drive ? 'В проёмы ворот и калитки' : 'В проём калитки'} трубу не варите.`, `Weld the rails in two rows, screw the ${FILL[q.fill][0][1]} to them. No rails across the ${q.drive ? 'gate\'s and the wicket\'s bays' : 'wicket\'s bay'}.`], 'fenceG', []],
    ['wicket', q.drive ? ['Ворота и калитка', 'Gate and wicket'] : ['Калитка', 'Wicket'], q.drive ? ['Распашные ворота — напротив въезда, калитка — в узкий пролёт.', 'The swing gate at the drive, the wicket in the narrow bay.'] : ['Повесьте калитку в пустой пролёт.', 'Hang the wicket in the empty bay.'], 'fenceG', []],
  ],
  blind: () => [
    ['form', ['Доски по контуру', 'Edge boards'], ['Опалубка вокруг дома. Ширина 1 м: шире свеса крыши.', 'Boards round the house. 1 m wide: wider than the eaves.'], 'blindG', ['wide']],
    ['bed', ['Песок и щебень', 'Sand and gravel'], ['Грунт уже утрамбован. Раскатайте геотекстиль, на него 6 см песка и 6 см щебня.', 'The soil is compacted already. Roll out the geotextile, on it 6 cm of sand and 6 cm of gravel.'], 'blindG', []],
    ['top', ['Сетка и бетон', 'Mesh and concrete'], ['Сетка на стульчиках, потом бетон. Выровняйте правилом: уклон 3 см на метр от стен.', 'Mesh on chairs, then concrete. Level it with the screed: a fall of 3 cm per metre away from the walls.'], 'blindG', ['mesh', 'level']],
    ['strip', ['Снять доски', 'Boards off'], ['Бетон набирает прочность три дня. Потом снимайте доски.', 'The concrete gains strength for three days. Then take the boards off.'], 'blindG', []],
  ],
  garage: () => [
    ['frame', ['Пояс и стропила', 'Ring beam and rafters'], ['Стены уже стоят. По верху залейте армопояс с каркасом. Когда окрепнет, на него мауэрлат, лаги и стропила.', 'The walls are up. Cast a ring beam with its cage on top. Once it is strong, the wall plate, the joists and the rafters.'], 'roofG', ['belt']],
    ['roof', ['Крыша', 'Roof'], ['Мембрана, обрешётка, лист снизу вверх. Закройте конёк и торцы планками.', 'Membrane, battens, the sheets from the eaves up. Close the ridge and the edges with trims.'], 'roofG', []],
    ['gate', ['Ворота', 'Gate'], ['Поднесите гаражные ворота к проёму 2,5 м.', 'Bring a garage gate to the 2.5 m opening.'], 'winG', []],
  ],
};
export const JOB_RULES = {
  span: [['Столбы не реже 2,5 м', 'Posts no farther than 2.5 m'], ['Пролёт длиннее: ветер выгнет прожилины и лист', 'A longer bay: the wind bends the rails and the sheet']],
  thin: [['Столбы от 60 мм', 'Posts of 60 mm or more'], ['Тонкие столбы под сплошным забором ветер наклонит', 'The wind tilts thin posts under a solid fence']],
  hinge: [['Столбы ворот и калитки от 80 мм', 'Gate posts of 80 mm or more'], ['На тонких столбах створки провиснут и не закроются', 'On thin posts the leaves sag and will not close']],
  wide: [['Шире свеса крыши', 'Wider than the eaves'], ['Вода с крыши льёт за край и размывает грунт у фундамента', 'The roof\'s water falls past the edge and washes the soil out by the foundation']],
  mesh: [['Сетка в бетоне', 'Mesh in the concrete'], ['Без сетки бетон лопнет в первую зиму', 'Without the mesh the concrete cracks in the first winter']],
  level: [['Уклон выведен правилом', 'The slope screeded'], ['Поверхность в ямах: вода стоит у стены', 'The surface has hollows: water stands by the wall']],
};

// ---- the plot as the client hands it over ------------------------------------------------------------
export function siteOf(d) {
  const q = d.q, ops = (a) => [{ side: 'n', at: -a * 0.27, w: 1500, h: 1265, sill: 1012, key: 'pvc2' }, { side: 'n', at: a * 0.27, w: 1000, h: 2277, sill: 0, key: 'door1' }, { side: 's', at: -a * 0.25, w: 1500, h: 1265, sill: 1012, key: 'pvc2' }, { side: 's', at: a * 0.25, w: 1500, h: 1265, sill: 1012, key: 'pvc2' }, { side: 'e', at: 0, w: 1500, h: 1265, sill: 1012, key: 'pvc2' }];
  // (the garage: its gate on the drive's axis, 2,28 m clear, the slab low with a ramp)
  if (d.job === 'garage') return { cx: GATE, cz: 0, a: q.size[0], b: q.size[1], courses: 10, up: 100, ops: [{ side: 'n', at: 0, w: q.gate, h: 2277, sill: 0 }] };
  const [a, b] = q.size || [8, 6]; return { cx: 0, cz: d.job === 'fence' ? 4 : 0, a, b, courses: 11, ops: ops(a), belt: true, roof: { style: 'gable' } };
}
export function seedJob(app, d) {
  clientHouse(app, siteOf(d));
  if (d.job !== 'fence') return;
  app.settings.fenceKind = d.q.fill;
}
// (the line's ends, sprayed on the ground by the client — levels.js draws them until the string is pulled)
export const endsOf = (d) => [-1, 1].map((k) => [(d.q.cx + k * d.q.len / 2) * M, FRONT]);
// a string let go near the client's marks ends at them (a finger is not that exact)
export function snapFence(d, pts) {
  if (d?.job !== 'fence' || !pts || pts.length < 2) return pts;
  const near = (p) => endsOf(d).find((c) => Math.hypot(c[0] - p[0], c[1] - p[1]) < 1.6 * M), A = near(pts[0]), B = near(pts.at(-1));
  return A && B && A[0] !== B[0] ? [A, B] : pts;
}

// ---- how far it is: { stage: { ok, k }, q: { rule: true | false | null } } — read off the records ----
const S = (ok, k) => ({ ok: !!ok, k: ok ? 1 : Math.max(0, Math.min(0.95, k || 0)) });
export function checkJob(app, d) {
  const O = app.objects, q = {}, out = { q };
  if (d.job === 'fence') {
    const r = O.all('fence').filter((f) => f.pegs && f.pts.every((p) => Math.abs(p[1] - FRONT) < 2.5 * M)).sort((a, b) => lengthMm(b) - lengthMm(a))[0], len = r ? lengthMm(r) / 1000 : 0, P = r?.pegs || [], B = r ? bays2(r) : [], n = P.length || 1;
    const hung = (b, k) => b.gate >= 0 && String(r.gates[b.gate].type).startsWith('wicket') === k, gate = B.find((b) => hung(b, true)) || B.filter((b) => !b.railed && b.gate < 0 && b.L >= 800 && b.L <= 1500).sort((a, b) => Math.abs(a.L - 1000) - Math.abs(b.L - 1000))[0];
    const drive = d.q.drive ? B.find((b) => { const a = pointAtS(r, b.a.s)[0], c = pointAtS(r, b.b.s)[0]; return b.L >= 3000 && b.L <= 4500 && Math.min(a, c) < (GATE - 0.7) * M && Math.max(a, c) > (GATE + 0.7) * M; }) : null, ways = [gate, ...(d.q.drive ? [drive] : [])], all = ways.every(Boolean), rest = B.filter((b) => !ways.includes(b)), long = len >= d.q.len - 1.5 && len <= d.q.len + 2, fixed = (p) => !!p.pillar || app.wallTool.fence.fixed(r, p);
    out.line = S(long && all, long ? 0.7 : Math.min(0.6, len / d.q.len * 0.6));
    out.posts = S(r && long && P.every((p) => p.pillar || (p.post && p.post.h >= 1700)), P.reduce((s, p) => s + (p.post ? 1 : p.hole ? 0.5 : 0), 0) / n);
    out.conc = S(r && out.posts.ok && P.every(fixed), P.filter((p) => p.post && fixed(p)).length / n);
    const right = r && (!(r.filled || []).length || r.kind === d.q.fill), done = rest.filter((b) => b.filled).length;
    out.fill = S(rest.length && all && out.conc.ok && right && done === rest.length, right ? rest.reduce((s, b) => s + (b.filled ? 1 : b.railed ? 0.5 : 0), 0) / Math.max(1, rest.length) : 0);
    out.wicket = S(all && hung(gate, true) && (!drive || hung(drive, false)), ways.filter((b, i) => b && hung(b, !i)).length / ways.length);
    const posts = P.filter((p) => p.post);
    q.span = r && long ? !rest.some((b) => b.L > 2550) : null; q.thin = posts.length ? !posts.some((p) => p.post.a < 60) : null;
    if (d.rules.includes('hinge')) q.hinge = ways.some((b) => b?.gate >= 0) ? !ways.some((b) => b && b.gate >= 0 && [b.a, b.b].some((p) => p.post && p.post.a < 80)) : null;
  } else if (d.job === 'blind') {
    const r = O.all('blind').at(-1), has = (l) => (r ? 1 - leftOf(r, l) : 0), conc = r?.finKind === 'conc', tile = r?.finKind === 'tile';
    out.form = S(r && (r.form || r.stripped), 0);
    const g = has('geo'), s = has('sand'), v = has('grav'), covered = (r?.fill || 0) >= 0.95 || (tile && has('fin') >= 0.95);
    out.bed = S(covered || (g >= 0.9 && s >= 0.9 && v >= 0.9), (g + s + v) / 3);
    out.top = S(covered, conc ? 0.3 + 0.65 * (r.fill || 0) : tile ? has('fin') : has('mesh') * 0.3);
    out.strip = S(covered && r.stripped, 0); out.wait = !!(conc && covered && !r.stripped && uStrength({ pourT: r.pourT ?? r.wetT ?? r.castT }, app.clock) < 1);
    q.wide = r ? (r.Wmm || 0) >= 800 : null; q.mesh = !r || tile ? null : has('mesh') >= 0.85 ? true : conc && r.fill > 0.5 ? false : null;
    q.level = conc && covered && r.sm?.length ? r.sm.filter((x) => x >= 0.55).length / r.sm.length >= 0.8 : null;
  } else {
    const [a, b] = d.q.size, H = houseCheck(app, { area: [a * b * 0.85, a * b * 1.15], high: 2.1, masonry: (a + b) * 1.1, windows: 0 }), R = O.all('proof'), slab = O.all('belt').some((x) => x.kind === 'slab' && x.fill > 0.9);
    const has = (k) => R.some((r) => r.done?.[k] === true), steps = (ks) => ks.filter(has).length / ks.length, belt = O.all('belt').some((x) => x.fill > 0.9);
    out.frame = S(has('frame') || slab, (belt ? 0.4 : 0) + 0.6 * steps(['plate', 'joists', 'ridge', 'frame']));
    out.roof = S(R.length ? has('cover') && has('trim') : H.roof.ok, R.length ? steps(['memb', 'battens', 'cover', 'trim']) : H.roof.k);
    out.gate = S(O.all('window').some((w) => String(w.key).startsWith('gar')), 0); q.belt = H.q.belt ?? null;
  }
  return out;
}
// what the client pays for the work: a fifth off for each mistake, three fifths at the most; and what is left of the materials' money
export function payOf(d, st, left) { const bad = Object.values(st.q).filter((v) => v === false).length, off = Math.round(d.pay * Math.min(0.6, bad * 0.2) / 10) * 10; return { bad, off, left: Math.round(left), total: Math.max(0, Math.round(d.pay - off + left)) }; }
