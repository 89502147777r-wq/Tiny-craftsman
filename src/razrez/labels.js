import * as THREE from 'three';

// The explainer's captions (the owner's reference 2026-12-16): a bold capital title in the colour of what it names, a line under it in
// white (the temperature, the number), a thin leader to a dot on the thing itself. The film is for an English-speaking audience (the
// owner 2026-12-08), so the captions are English. Each label: its anchor in the room (m), where its text sits on the screen (x as a
// fraction of the width, left or right aligned; y follows the anchor, shifted by dy of the height), its opacity set by the film.
const CSS = `
#rz-labels { position: fixed; inset: 0; pointer-events: none; font-family: -apple-system, "SF Pro Display", "Helvetica Neue", "Segoe UI", Roboto, Arial, sans-serif; }
#rz-labels svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
#rz-labels .lb { position: absolute; transform: translateY(-50%); white-space: nowrap; text-shadow: 0 1px 2px rgba(0,0,0,.45), 0 2px 12px rgba(0,0,0,.35); }
#rz-labels .lb.r { text-align: right; transform: translate(-100%, -50%); }
#rz-labels .lb b { display: block; font-weight: 800; font-size: min(6.4vw, 3.6vh); letter-spacing: .01em; line-height: 1.02; text-transform: uppercase; }
#rz-labels .lb i { display: block; font-style: normal; font-weight: 600; font-size: min(3.9vw, 2.2vh); color: #fff; margin-top: .15em; letter-spacing: .02em; }
`;
export const COLORS = { hot: '#ff4b33', warm: '#ff9a3c', cool: '#ffd27a', cooled: '#a9dcf6', cold: '#62b0ff', white: '#ffffff', bad: '#ff5a4a', good: '#5fd37a' };

export function buildLabels(camera, canvas) {
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const root = document.createElement('div'); root.id = 'rz-labels'; document.body.appendChild(root);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); root.appendChild(svg);
  const L = new Map();
  // add(id, { at: [x,y,z], x: 0.06, right: false, dy: 0, title, sub, color })
  function add(id, o) {
    const el = document.createElement('div'); el.className = 'lb' + (o.right ? ' r' : '');
    el.innerHTML = `<b style="color:${COLORS[o.color] || o.color || '#fff'}">${o.title}</b>${o.sub ? `<i>${o.sub}</i>` : ''}`; root.appendChild(el);
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline'); line.setAttribute('fill', 'none'); line.setAttribute('stroke', '#fff'); line.setAttribute('stroke-width', '1.6');
    line.setAttribute('stroke-linecap', 'round'); line.style.filter = 'drop-shadow(0 1px 2px rgba(0,0,0,.5))';
    const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle'); dot.setAttribute('r', '3.2'); dot.setAttribute('fill', '#fff');
    svg.appendChild(line); svg.appendChild(dot);
    L.set(id, { o, el, line, dot, a: 0, at: new THREE.Vector3(...o.at) });
  }
  const v = new THREE.Vector3();
  // alphas: { id: 0…1 } — the film fades them; update() places them for the camera as it is now
  function update(alphas = {}) {
    const W = canvas.clientWidth, H = canvas.clientHeight;
    for (const [id, l] of L) {
      const a = alphas[id] ?? 0; l.a = a;
      const show = a > 0.01; l.el.style.display = show ? '' : 'none'; l.line.style.display = l.dot.style.display = show ? '' : 'none'; if (!show) continue;
      v.copy(l.at).project(camera); const px = (v.x + 1) / 2 * W, py = (1 - v.y) / 2 * H;
      const tx = l.o.x * W, ty = py + (l.o.dy || 0) * H;
      l.el.style.left = tx + 'px'; l.el.style.top = ty + 'px'; l.el.style.opacity = a;
      // the leader: from under the text's edge toward the anchor
      const r = l.el.getBoundingClientRect(), ex = l.o.right ? tx + 6 : tx + r.width + 6, ey = ty + r.height * 0.08 - r.height * 0.5 + (l.o.sub ? r.height * 0.32 : r.height * 0.5);
      l.line.setAttribute('points', `${ex},${ey} ${px},${py}`); l.line.style.opacity = a; l.dot.setAttribute('cx', px); l.dot.setAttribute('cy', py); l.dot.style.opacity = a;
    }
  }
  return { add, update, labels: L };
}
