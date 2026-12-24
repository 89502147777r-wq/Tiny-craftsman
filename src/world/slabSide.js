import { MODEL_SCALE, M_SAND, M_SOIL } from '../config.js';

// The slot left between a slab and the bank it was cast against (the owner, 438: «ямки у углов плиты»): a pit's wall crumbles as it stands —
// one or two cells of it (30–60 mm) go down 130–190 mm all along the slab, the boards hide it, and when they come off nobody filled it.
// On a site the slot is packed with the soil dug out there, rammed, up to the ground round it: so it is done as the boards are taken off
// (stripJob.js), whoever takes them — a crew or the player. Only a slot: ≤ 160 mm from the concrete up onto the bank; a wide pit dug round
// it, a trench beside it are the player's own and stay as they are. Never over the concrete's own top.
const M = 1 / MODEL_SCALE, MM = M / 1000, wave = (a) => (Math.sin(a / MM / 14.3) + Math.sin(a / MM / 21.7 + 2)) * 1.5 * MM;   // (± 3 mm, 90–140 mm long)

// the slot's cells by the concrete inside box [x0, z0, x1, z1] (model units) → [{ i, h: to be added, a: its place round the slab, 0…1 }]
export function slotCells(t, box) {
  const { nx: n, nat, loose, conc, top } = t, R = Math.max(2, Math.round(160 * MM / t.cell)), FAR = R + 5, out = [];
  const a0 = Math.max(FAR, Math.floor(t.toCellX(box[0])) - R), a1 = Math.min(t.rx - FAR, Math.ceil(t.toCellX(box[2])) + R), b0 = Math.max(FAR, Math.floor(t.toCellZ(box[1])) - R), b1 = Math.min(t.rz - FAR, Math.ceil(t.toCellZ(box[3])) + R);
  const cx = (a0 + a1) / 2, cz = (b0 + b1) / 2, H = (i) => nat[i] + loose[i], cast = (i) => conc[i] > 60 * MM && t.cSpill[i] !== 1;
  for (let iz = b0; iz <= b1; iz++) for (let ix = a0; ix <= a1; ix++) {
    const i = iz * n + ix; if (conc[i] > 1e-6 || t.wall[i]) continue;
    let c = -1, dx = 0, dz = 0, bd = R * R + 1;   // (the slab's cell nearest to it)
    for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++) { const d = u * u + v * v; if (d >= bd) continue; const k = (iz + v) * n + ix + u; if (cast(k)) { bd = d; c = k; dx = -u; dz = -v; } }
    if (c < 0) continue;
    // (out from the concrete through it: where the bank is, and how high)
    const l = Math.hypot(dx, dz), px = ix - dx, pz = iz - dz, S = []; let shut = false;
    for (let d = 1; d <= FAR; d++) { const k = Math.round(pz + dz / l * d) * n + Math.round(px + dx / l * d); if (conc[k] > 1e-6 && d > 1) { shut = true; break; } S.push(H(k)); }
    if (shut) continue;
    const bank = S.slice(R).sort((p, q) => p - q)[(FAR - R) >> 1], rise = 6 * MM * Math.max(0, 1 - (l - 1) * t.cell / (130 * MM)), level = Math.min(bank + rise + (rise > 0 ? wave(t.toWorldX(ix) + t.toWorldZ(iz) * 1.3) : 0), H(c) + conc[c] + top[c]);   // (6 mm up to the concrete: water runs off it)
    if (!S.slice(0, R).some((h) => h > bank - 25 * MM)) continue;   // (no bank that near: not a slot)
    const h = level - H(i); if (h > 2 * MM) out.push({ i, h, d: l, a: (Math.atan2(iz - cz, ix - cx) / (2 * Math.PI) + 1) % 1 });
  }
  return out.some((c) => c.h > 20 * MM) ? out : [];   // (a slab on level ground: nothing to pack)
}

// packed step by step: u 0…1 — the soil thrown in along the slab and rammed behind (12 % over its level until it is). F: from `slotStart`
export function slotStart(t, box) {
  const cells = slotCells(t, box); if (!cells.length) return null; let x0 = 1e9, z0 = 1e9, x1 = -1, z1 = -1, v = 0;
  for (const c of cells) { const x = c.i % t.nx, z = (c.i / t.nx) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); v += c.h; c.y = t.nat[c.i] + t.loose[c.i]; }
  return { cells, box: [x0, z0, x1, z1], vol: v * t.cellArea, u: 0 };
}
export function slotTo(t, F, u) {
  const mat = t.natMat === M_SAND ? M_SAND : M_SOIL, on = (c, at, len) => (u >= 1 ? 1 : Math.max(0, Math.min(1, (u * 1.6 - c.a - at) / len)));
  for (const c of F.cells) {
    const { i } = c, r = on(c, 0.2, 0.16), want = c.h * on(c, 0, 0.16) * (1 + 0.12 * (1 - r)), d = c.y + want - t.nat[i] - t.loose[i];   // (by its level, not by what was thrown in: the soil slides about in the slot while it is filled)
    if (d > 1e-8) t._push(i, d, mat); else if (d < -1e-8) t._pop(i, -d); if (r < 1) continue;
    // (rammed: ground again, of the ground's own look — left loose or marked rammed it was a dark smooth band, the slot still, to the eye: the realist)
    c.L ??= t.loose[i]; const left = c.L * Math.pow(1 - on(c, 0.36, 0.24), 3), g = t.loose[i] - left; if (g > 0) t.nat[i] += t._pop(i, g); if (left <= 1e-7) { t.nat[i] += t.loose[i]; t.setLooseSoil(i, 0); t.ldep[i] = 0; } t.comp[i] = 0;
  }
  F.u = u; t._touch(...F.box);
}

// the slabs cast before 438, their boards off: their slots packed when the save is opened — a project's; one cast by hand if the slot runs along ≥ 70 % of
// it (what is dug by one side of it is the player's)
export function mendSlots(app) {
  const t = app.terrain, O = app.objects; let n = 0;
  for (const o of O.all('outline')) {
    if (o.kind !== 'rect' || O.all('form').some((f) => f.outlineId === o.id)) continue;
    const b = [Math.min(o.x0, o.x1), Math.min(o.z0, o.z1), Math.max(o.x0, o.x1), Math.max(o.z0, o.z1)], F = slotStart(t, b); if (!F) continue;
    const own = !O.all('project').some((p) => p.x > b[0] && p.x < b[2] && p.z > b[1] && p.z < b[3]), low = F.cells.filter((c) => c.d < 1.2 && c.h > 20 * MM).length;
    if (own && low * t.cell < 0.7 * 2 * (b[2] - b[0] + b[3] - b[1])) continue;
    slotTo(t, F, 1); n += F.cells.length;
  }
  return n;
}

// A slab's cage standing out of its concrete (the owner's picture, 444: a crew tied it for the slab set in the player's own settings — 300 — and cast
// 250): its upper mesh let down to 40 mm under the top, its ties, the frogs and the U-bars with it. → how many were mended
export function mendCages(app) {
  const t = app.terrain, O = app.objects; let n = 0;
  for (const c of O.all('cage')) {
    const o = c.outlineId != null && O.get(c.outlineId); if (!o || o.kind !== 'rect' || !c.bars?.length) continue; const ys = c.bars.map((b) => b[1]), lo = Math.min(...ys), hi = Math.max(...ys), mid = (lo + hi) / 2, d = c.d || c.bars[0][6], S = []; if (hi - lo < 4 * d) continue;
    for (let k = 1; k < 8; k++) for (let j = 1; j < 8; j++) { const i = t.index(o.x0 + (o.x1 - o.x0) * k / 8, o.z0 + (o.z1 - o.z0) * j / 8); if (t.conc[i] > 60 * MM) S.push(t.nat[i] + t.loose[i] + t.conc[i]); }
    if (S.length < 45) continue; const top = S.sort((a, b) => a - b)[S.length >> 1]; if (hi + d / 2 < top - 15 * MM) continue;
    const dy = Math.max(top - 40 * MM - d / 2, lo + 5 * d) - hi, down = (v, i) => v.map((q, k) => (i.includes(k) ? q + dy : q));
    O.update(c.id, { bars: c.bars.map((b) => (b[1] > mid ? down(b, [1, 4]) : b)), ties: (c.ties || []).map((q) => (q[1] > mid ? down(q, [1]) : q)), frogs: (c.frogs || []).map((q) => down(q, [4])), ubars: (c.ubars || []).map((q) => down(q, [5])) }); n++;
  }
  return n;
}
