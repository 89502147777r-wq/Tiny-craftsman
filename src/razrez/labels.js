import * as THREE from 'three';

// What is drawn over the picture — on a 2D canvas, the same live and in the recorded video (the owner 2026-12-16):
//  · the explainer's captions (his reference): a bold capital title in the colour of what it names, a white line under it, a thin leader
//    to a dot on the thing itself — English (the film's audience);
//  · the time of day: a quiet sun and moon in the top corner, one fading into the other as the light outside changes.
export const COLORS = { hot: '#ff4b33', warm: '#ff9a3c', cool: '#ffd27a', cooled: '#a9dcf6', cold: '#62b0ff', white: '#ffffff', bad: '#ff5a4a', good: '#5fd37a' };
// the letters' heights (of the frame's height): the breakdowns' captions are 4,5–6,5 % (ours were 2,6–3,2 % — too small on a phone)
export const SIZE = { title: 0.05, sub: 0.027, question: 0.046 };
const FONT = '-apple-system, "SF Pro Display", "Helvetica Neue", "Segoe UI", Roboto, Arial, sans-serif';
// our own caption font (the owner 2026-12-18: «шрифт будет наш, цвета — по ситуации»; for the films from series 4 on — series 1–3 are
// published and stay as they are): assets/fonts/TinyCraftsmanCaption-*.ttf (scripts/font-build-caption.py), Latin capitals only.
// One font; the colour says the situation: danger / a mistake — the logo's red, cold / ice — ice blue, right / the fix — green, warm — amber,
// a fact or a figure — white. The old colour names map onto these.
export const BRAND_COLORS = { danger: '#ce181e', cold: '#78c4ff', good: '#34c454', warm: '#ffb048', fact: '#fafaf8' };
const BRAND_OF = { hot: 'danger', bad: 'danger', warm: 'warm', cool: 'warm', cooled: 'cold', cold: 'cold', white: 'fact', good: 'good' };
let brandFont = null;
export function loadBrandFont() {
  if (!brandFont) brandFont = Promise.all([['TC Caption Heavy', 'Heavy'], ['TC Caption Bold', 'Bold']].map(([fam, w]) =>
    new FontFace(fam, `url(${new URL(`../../assets/fonts/TinyCraftsmanCaption-${w}.ttf`, import.meta.url)})`).load().then((f) => { document.fonts.add(f); return f; })));
  return brandFont;
}

export function buildLabels(camera, { brand = false } = {}) {
  // (brand: our font and colours — await loadBrandFont() before the first frame)
  const FH = brand ? '"TC Caption Heavy"' : FONT, FB = brand ? '"TC Caption Bold"' : FONT;
  const PAL = brand ? Object.fromEntries(Object.entries(COLORS).map(([k]) => [k, BRAND_COLORS[BRAND_OF[k]] || COLORS[k]]).concat(Object.entries(BRAND_COLORS))) : COLORS;
  const L = new Map(); const bends = {};
  // add(id, { at: [x,y,z], x: 0.06 (of the width), right, dy (of the height, from the anchor), title, sub, color })
  const add = (id, o) => L.set(id, { o, at: new THREE.Vector3(...o.at) });
  const v = new THREE.Vector3();
  // (brand: a figure stands on a tile in its situation's colour — chamfered, like the logo's red letters; its text white, or ink on a light tile)
  const ink = (hex) => { const c = parseInt(String(hex).slice(1), 16); return (0.299 * (c >> 16) + 0.587 * ((c >> 8) & 255) + 0.114 * (c & 255)) / 255 > 0.6 ? '#16161a' : '#fafaf8'; };
  // (a stock colour → the brand colour nearest to it: the gauge's red/orange/white readout → danger/warm/fact tile)
  const rgb = (h) => { const c = parseInt(String(h).slice(1), 16); return [c >> 16, (c >> 8) & 255, c & 255]; };
  const nearBrand = (h) => { const p = rgb(h); let best = BRAND_COLORS.danger, d0 = 1e9;
    for (const c of Object.values(BRAND_COLORS)) { const q = rgb(c), d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2; if (d < d0) { d0 = d; best = c; } } return best; };
  const isFigure = (t) => /^[−+\-]?\d/.test(t);
  function tile(ctx, x, y, w, h, color) { const c = 0.2 * Math.min(w, h); ctx.fillStyle = color; ctx.beginPath();
    ctx.moveTo(x + c, y); ctx.lineTo(x + w - c, y); ctx.lineTo(x + w, y + c); ctx.lineTo(x + w, y + h - c); ctx.lineTo(x + w - c, y + h); ctx.lineTo(x + c, y + h); ctx.lineTo(x, y + h - c); ctx.lineTo(x, y + c); ctx.closePath(); ctx.fill(); }
  // (a figure's text on its tile: right- or left-aligned at x, its baseline y; fs the letters' size)
  function onTile(ctx, txt, x, y, fs, color, right) { const tw = ctx.measureText(txt).width, px = 0.28 * fs, py = 0.2 * fs, x0 = right ? x - tw - px : x - px;
    const sb = ctx.shadowBlur; tile(ctx, x0, y - fs * 0.78 - py, tw + 2 * px, fs * 0.78 + 2 * py, color); ctx.shadowBlur = 0; ctx.fillStyle = ink(color); ctx.fillText(txt, x, y); ctx.shadowBlur = sb; }
  // (brand: the house-pin on the thing instead of the leader — the logo's house, in the caption's colour, white-edged, standing on the point)
  function housePin(ctx, x, y, s, color) { const P = [[0, 0], [-0.13, -0.26], [-0.42, -0.26], [-0.42, -0.92], [-0.62, -0.92], [0, -1.5], [0.62, -0.92], [0.42, -0.92], [0.42, -0.26], [0.13, -0.26]];
    const sb = ctx.shadowBlur; ctx.shadowBlur = 0; ctx.beginPath(); P.forEach(([a, b], n) => (n ? ctx.lineTo : ctx.moveTo).call(ctx, x + a * s, y + b * s)); ctx.closePath();
    ctx.lineJoin = 'miter'; ctx.lineWidth = 0.14 * s; ctx.strokeStyle = '#fff'; ctx.stroke(); ctx.fillStyle = color; ctx.fill();
    ctx.fillStyle = ink(color); ctx.fillRect(x - 0.12 * s, y - 0.64 * s, 0.24 * s, 0.38 * s); ctx.shadowBlur = sb; }
  // draw everything onto ctx of W×H (CSS pixels × k): alphas {id: 0…1}; day 0…1
  function draw(ctx, W, H, alphas = {}, day = 1) {
    ctx.save();
    const u = W / 100;   // (a unit: 1 % of the width)
    // ---- the sun and the moon (quiet: white, 55 % at most, a soft shadow)
    const cx = W - 9 * u, cy = 7 * u + Math.max(0, (H - W * 16 / 9) / 2), r = 3 * u;
    ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 1.2 * u;
    if (day > 0.01) { ctx.globalAlpha = 0.55 * day; ctx.fillStyle = '#fff'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 0.55 * u; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(cx, cy, r * 0.62, 0, Math.PI * 2); ctx.fill();
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r * 0.95, cy + Math.sin(a) * r * 0.95); ctx.lineTo(cx + Math.cos(a) * r * 1.3, cy + Math.sin(a) * r * 1.3); ctx.stroke(); } }
    if (day < 0.99) { ctx.globalAlpha = 0.55 * (1 - day); ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(cx, cy, r * 0.85, 0, Math.PI * 2); ctx.arc(cx + r * 0.42, cy - r * 0.22, r * 0.72, 0, Math.PI * 2, true); ctx.fill('evenodd'); }
    // ---- the fast clock's counter «+N MIN» under the sun (the realist 2026-12-17: the sign that time runs fast on screen all the while
    // the slow things go on — the glass drying)
    if ((alphas.minutes ?? 0) > 0) { const fs = 3.4 * H / 100; ctx.globalAlpha = Math.min(1, alphas.minutes / 1.5); ctx.font = `800 ${fs}px ${FH}`; ctx.textAlign = 'right';
      ctx.lineJoin = 'round'; ctx.lineWidth = fs * 0.16; ctx.strokeStyle = 'rgba(0,0,0,.8)'; const txt = `+${Math.round(alphas.minutes)} MIN`, x = W - 4 * u, y = cy + r * 1.6 + fs;
      if (brand) onTile(ctx, txt, x, y, fs, BRAND_COLORS.warm, true); else { ctx.strokeText(txt, x, y); ctx.fillStyle = '#ffd23f'; ctx.fillText(txt, x, y); } ctx.globalAlpha = 1; }
    // ---- a big readout under the moon (series 3: the gauge's «275 ATM»): {a, text, color, shake}
    const ro = alphas.readout; if (ro && ro.a > 0.01) { const fs = 6.2 * H / 100, sh = ro.shake ? Math.sin((ro.text.length + parseInt(ro.text, 10)) * 7.3) * 0.25 * u : 0;
      ctx.globalAlpha = ro.a; ctx.font = `900 ${fs}px ${FH}`; ctx.textAlign = 'right'; ctx.lineJoin = 'round'; ctx.lineWidth = fs * 0.15; ctx.strokeStyle = 'rgba(0,0,0,.85)';
      const x = W - 4 * u + sh, y = cy + r * 1.7 + fs; if (brand) onTile(ctx, ro.text, x, y, fs, PAL[ro.tile] || nearBrand(ro.color || BRAND_COLORS.danger), true); else { ctx.strokeText(ro.text, x, y); ctx.fillStyle = ro.color || '#fff'; ctx.fillText(ro.text, x, y); }
      // (smaller lines under it: {sub: [..]} — the psi, the fast clock)
      (ro.sub || []).forEach((s, i) => { const f2 = fs * 0.5; ctx.font = `800 ${f2}px ${FB}`; ctx.lineWidth = f2 * 0.15; const y2 = y + fs * (brand ? 0.45 : 0.25) + f2 * 1.25 * (i + 1); ctx.strokeText(s, W - 4 * u, y2); ctx.fillStyle = '#fff'; ctx.fillText(s, W - 4 * u, y2); });
      ctx.globalAlpha = 1; }
    // ---- the captions
    for (const [id, l] of L) {
      const a = alphas[id] ?? 0; if (a < 0.01) continue;
      v.copy(l.at).project(camera); const px = (v.x + 1) / 2 * W, py = (1 - v.y) / 2 * H;
      // (the pop: 85 % → 102 % → 100 % as it comes in — the breakdowns 2026-12-17: the words spring in, ≈ 150 ms)
      const k = 0.85 + 0.15 * a + 0.08 * Math.sin(Math.PI * a);
      // ---- a question at the top (no leader): centred, two lines at most, *the words* in o.hl's colour (the breakdowns: the hook's
      // question on screen from 0 s, the keyword coloured, letters ≈ 4,5 % of the height, in Shorts' safe zone — below the top 12 %)
      if (l.o.top !== undefined) {
        const lines = l.o.title.split('\n'); let fs = SIZE.question * H;
        ctx.font = `900 ${fs}px ${FH}`; const wide = Math.max(...lines.map((x) => ctx.measureText(x.replace(/\*/g, '').toUpperCase()).width));
        fs *= Math.min(1, 0.9 * W / wide) * k;   // (the widest line within 90 % of the width)
        ctx.globalAlpha = a; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.font = `900 ${fs}px ${FH}`; ctx.lineJoin = 'round';
        lines.forEach((line, n) => {
          const parts = line.split('*'), y = l.o.top * H + fs * (1 + 1.18 * n);
          const w = parts.reduce((sum, p) => sum + ctx.measureText(p.toUpperCase()).width, 0); let x = (W - w) / 2;
          parts.forEach((p, j) => { const txt = p.toUpperCase(); ctx.lineWidth = fs * 0.16; ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 0.8 * u;
            ctx.strokeText(txt, x, y); ctx.shadowBlur = 0; ctx.fillStyle = j % 2 ? (PAL[l.o.hl] || l.o.hl || '#ffd23f') : '#fff'; ctx.fillText(txt, x, y); x += ctx.measureText(txt).width; });
        });
        continue;
      }
      const tx = l.o.x * W, ty = py + (l.o.dy || 0) * H, ts = Math.min(8.6 * u, SIZE.title * H) * k, ss = Math.min(4.6 * u, SIZE.sub * H) * k;
      ctx.globalAlpha = a; ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 0.9 * u; ctx.shadowOffsetY = 0.2 * u;
      ctx.textAlign = l.o.right ? 'right' : 'left'; ctx.textBaseline = 'alphabetic';
      ctx.font = `800 ${ts}px ${FH}`; ctx.fillStyle = PAL[l.o.color] || l.o.color || '#fff';
      const title = l.o.title.toUpperCase();
      if (brand) {   // (the owner 2026-12-18: a broken leader from the house-pin, the title on its shelf, the sub under it; the bend ALWAYS
        // obtuse — the slant goes on outward from the shelf's end, never back under the text: the text moves aside if the pin is under it)
        const fig = isFigure(title), pad = fig ? 0.28 * ts : 0, sy = ty + (fig ? 0.34 : 0.22) * ts, s = 6.5 * u * k, col = ctx.fillStyle;
        const tw = ctx.measureText(title).width; ctx.font = `600 ${ss}px ${FB}`; const sw = l.o.sub ? ctx.measureText(l.o.sub).width : 0;
        const w = Math.max(tw + 2 * pad, sw), hx = px, hy = py - 1.5 * s, g = 0.8 * u, m = Math.max(3 * u, 0.6 * Math.abs(hy - sy)), lo = 2 * u, hi = W - 2 * u;
        let x0 = l.o.right ? tx - w + pad : tx - pad;                  // (the block as placed: x0 … x0 + w)
        const okR = x0 + w + g + m <= hx, okL = x0 - g - m >= hx;   // (the pin clear of the block, the bend obtuse, as placed)
        if (!okR && !okL) {   // (aside: m as wanted where it fits, steeper where the screen is short — down to 110° at the bend)
          const mMin = 0.36 * Math.abs(hy - sy), roomR = Math.min(m, hi - w - g - hx), roomL = Math.min(m, hx - g - w - lo), rightFirst = x0 + w / 2 > hx;
          const right = rightFirst ? (roomR >= mMin || roomR >= roomL) : !(roomL >= mMin || roomL >= roomR);
          x0 = right ? hx + g + roomR : hx - g - roomL - w;
        }
        const toR = hx > x0 + w / 2, ex = toR ? x0 + w + g : x0 - g;
        ctx.textAlign = 'left'; ctx.font = `800 ${ts}px ${FH}`; ctx.fillStyle = col;
        if (fig) onTile(ctx, title, x0 + pad, ty, ts, col, false); else ctx.fillText(title, x0, ty);
        if (l.o.sub) { ctx.font = `600 ${ss}px ${FB}`; ctx.fillStyle = '#fff'; ctx.fillText(l.o.sub, x0, sy + ss * 1.15); }
        ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(1.6, 0.45 * u); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.beginPath(); ctx.moveTo(toR ? x0 : x0 + w, sy); ctx.lineTo(ex, sy); ctx.lineTo(hx, hy); ctx.stroke();
        const v1x = (toR ? x0 : x0 + w) - ex, v2x = hx - ex, v2y = hy - sy;   // (the bend's angle, for the test)
        bends[id] = Math.acos((v1x * v2x) / (Math.abs(v1x) * Math.hypot(v2x, v2y) || 1)) * 180 / Math.PI;
        housePin(ctx, px, py, s, col); ctx.shadowOffsetY = 0; continue;
      }
      ctx.fillText(title, tx, ty);
      const tw = ctx.measureText(title).width; let bottom = ty, w = tw;
      if (l.o.sub) { ctx.font = `600 ${ss}px ${FB}`; ctx.fillStyle = '#fff'; ctx.fillText(l.o.sub, tx, ty + ss * 1.3); w = Math.max(w, ctx.measureText(l.o.sub).width); bottom = ty + ss * 1.3; }
      // the leader: from beside the text toward the dot on the thing
      const ex = l.o.right ? tx - w - 0.8 * u : tx + w + 0.8 * u, ey = bottom - ss * 0.35;
      ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(1.4, 0.38 * u); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(px, py); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(px, py, Math.max(2.5, 0.8 * u), 0, Math.PI * 2); ctx.fill();
      ctx.shadowOffsetY = 0;
    }
    ctx.restore();
  }
  return { add, draw, labels: L, bends };
}
