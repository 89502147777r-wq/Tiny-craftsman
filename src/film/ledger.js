// A film's money as the viewer reads it (the format «$10,000 vs $1,000,000», 2026-12-10, the analyst's list): the sum big at the top
// left, «of $budget» small under it with a bar that fills to the budget (over it — red past the edge); each bill comes up as a line under
// the sum («+$1,587 Concrete») with the till, the sum rolling to its new total; the day small at the top right; a hidden line
// («Beachfront plot — $ ???») kept on the screen from the start and revealed at the end; the verdict («+$36 LEFT» / «−$1,639 OVER BUDGET»).
// Driven by the film's clock: plan.bills [[s, usd, label, kind?]], plan.verdict [s, text, 'ok'|'over'], plan.budget, plan.hidden.
const fmt = (v) => '$' + Math.round(v).toLocaleString('en-US');
const ease = (u) => 1 - Math.pow(1 - u, 3);

export class Ledger {
  constructor(d, plan) {
    this.d = d; this.plan = plan; this.sum = 0; this.shown = 0; this.roll = null; this.i = 0; this.day = 1; this.gone = false;
    const el = this.el = document.createElement('div'); el.className = 'f-ledger';
    el.innerHTML = `<div class="lg-sum" data-notr>$0</div><div class="lg-of" data-notr>of ${fmt(plan.budget)}</div><div class="lg-bar"><i></i></div><div class="lg-line" data-notr></div>${plan.hidden ? `<div class="lg-hidden" data-notr><span>${plan.hidden}</span> <b>$ ???</b></div>` : ''}<div class="lg-verdict" data-notr></div>`;
    const day = this.dayEl = document.createElement('div'); day.className = 'f-day'; day.setAttribute('data-notr', ''); day.textContent = 'DAY 1';
    d.el.appendChild(el); d.el.appendChild(day);
    this.$ = (s) => el.querySelector(s);
    d.each(() => { this.tick(); return false; });
  }
  setDay(n) { this.day = n; this.dayEl.textContent = `DAY ${n}`; }
  // (the totals off before the loop's seam: the hook's frame has the words of the start — the analyst)
  hide(on = true) { this.gone = on; this.el.style.opacity = on ? 0 : 1; this.dayEl.style.opacity = on ? 0 : 1; }
  tick() {
    const d = this.d, t = d.t, P = this.plan, B = P.bills;
    while (this.i < B.length && t >= B[this.i][0]) this._bill(B[this.i++]);
    if (this.roll) {
      const u = Math.min(1, (t - this.roll.t0) / this.roll.dur), v = this.roll.from + (this.roll.to - this.roll.from) * (this.roll.slow ? slowAtBudget(u, this.roll, P.budget) : ease(u));
      this.shown = v; if (u >= 1) this.roll = null;
    }
    this.$('.lg-sum').textContent = fmt(this.shown);
    const over = this.shown > P.budget;
    this.el.classList.toggle('over', over);
    this.$('.lg-bar i').style.width = `${Math.min(100, this.shown / P.budget * 100).toFixed(2)}%`;
    this.$('.lg-bar').classList.toggle('over', over);
    const line = this.$('.lg-line');
    if (this.lineT != null) { const a = t - this.lineT; line.style.opacity = a < 1.6 ? Math.min(1, a * 8).toFixed(2) : Math.max(0, 1 - (a - 1.6) * 5).toFixed(2); }
    const V = P.verdict;
    if (V && t >= V[0]) { const v = this.$('.lg-verdict'); v.textContent = V[1]; v.className = 'lg-verdict ' + V[2]; v.style.opacity = Math.min(1, (t - V[0]) * 6).toFixed(2); }
  }
  _bill([s, usd, label, kind]) {
    const d = this.d, app = d.app, from = this.shown, to = this.sum + usd;
    this.sum = to;
    const line = this.$('.lg-line');
    line.textContent = usd ? `+${fmt(usd)} ${label}` : `${fmt(0)} ${label}`; this.lineT = s;
    // (a big one rolls longer; the hidden line's reveal rolls slowest — it slows as it nears the budget, then goes over: the climax)
    this.roll = { t0: s, from, to, dur: kind === 'reveal' ? 1.6 : usd > 30000 ? 0.7 : 0.45, slow: kind === 'reveal' };
    if (kind === 'reveal') { const h = this.$('.lg-hidden'); if (h) { h.querySelector('b').textContent = '+' + fmt(usd); h.classList.add('open'); } }
    // the till: lower and heavier for a big bill; past the budget — a dull blow instead (the director's plan)
    if (kind === 'reveal') { app.sfx?.play?.('till', { vol: 1.0, rate: 0.8, gap: 0 }); d.each(() => { if (this.shown <= this.plan.budget) return false; app.sfx?.play?.('thud', { vol: 1.0, gap: 0 }); return true; }); }
    else if (usd) app.sfx?.play?.('till', { vol: usd > 30000 ? 0.95 : usd > 1000 ? 0.75 : 0.5, rate: usd > 30000 ? 0.86 : usd > 1000 ? 1 : 1.12, gap: 0.15 });
  }
}
// the reveal's roll: fast to near the budget, crawling over its last thousands, then over (u 0…1 → share of the way)
function slowAtBudget(u, r, budget) {
  const k = Math.max(0, Math.min(1, (budget - 3000 - r.from) / (r.to - r.from)));   // (the share of the way to $3,000 under the budget)
  if (u < 0.5) return k * ease(u / 0.5);
  if (u < 0.85) { const w = (u - 0.5) / 0.35, near = Math.min(1, (budget - r.from) / (r.to - r.from)); return k + (near - k) * w * w; }
  const near = Math.min(1, (budget - r.from) / (r.to - r.from)); return near + (1 - near) * ease((u - 0.85) / 0.15);
}
