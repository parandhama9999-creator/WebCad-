// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Steering wheel: a pointer-following wheel with Zoom, Rewind, Pan and Orbit wedges (own artwork and wording).
 * Command: STEERINGWHEEL (alias SW, NAVSWHEEL). Esc or the close button dismisses it.
 * Drag a wedge: Zoom = drag up/down, Pan = drag any way, Orbit = drag any way (a 2D view switches to a 3D view).
 * Rewind = click to step back through the views the wheel has changed (hold and drag to scrub). */
(() => {
  'use strict';
  const W = () => window.WebCAD, V3 = () => window.View3D;
  let el = null, on = false, hist = [], track = true, drag = null, lastX = 0, lastY = 0;
  const R = 78;
  const snap = () => (V3() && V3().active() ? { k: '3d', s: V3().snapshot() } : { k: '2d', s: { ...W().view } });
  const put = (h) => { if (h.k === '3d' && V3()) V3().restore(h.s); else if (h.k === '2d') { if (V3() && V3().active()) V3().setView('Top', { instant: true }); Object.assign(W().view, h.s); W().refreshAll && W().refreshAll(); } W().api.redraw && W().api.redraw(); };
  const push = () => { hist.push(snap()); if (hist.length > 40) hist.shift(); };
  const wedge = (a0, a1) => { const p = (a, r) => [R + r * Math.cos(a), R + r * Math.sin(a)]; const [x0, y0] = p(a0, R - 2), [x1, y1] = p(a1, R - 2), [x2, y2] = p(a1, 24), [x3, y3] = p(a0, 24); return `M${x0} ${y0}A${R - 2} ${R - 2} 0 0 1 ${x1} ${y1}L${x2} ${y2}A24 24 0 0 0 ${x3} ${y3}Z`; };
  const D = Math.PI / 180;
  const WEDGES = [
    { id: 'zoom', name: 'Zoom', a: [-135, -45], icon: 'M-5 -1a4 4 0 118 0a4 4 0 01-8 0M2 2l4 4' },
    { id: 'rewind', name: 'Rewind', a: [-45, 45], icon: 'M-6 0l5-4v8zM1 0l5-4v8z' },
    { id: 'pan', name: 'Pan', a: [45, 135], icon: 'M-5 0h10M0 -5v10M-5 0l2-2M-5 0l2 2M5 0l-2-2M5 0l-2 2M0 -5l-2 2M0 -5l2 2M0 5l-2-2M0 5l2-2' },
    { id: 'orbit', name: 'Orbit', a: [135, 225], icon: 'M-6 0a6 3 -30 1012 0a6 3 -30 10-12 0M0 0h.1' },
  ];
  function build() {
    el = document.createElement('div'); el.id = 'navWheel'; el.hidden = true;
    const lab = (w) => { const m = (w.a[0] + w.a[1]) / 2 * D; return [R + 50 * Math.cos(m), R + 50 * Math.sin(m)]; };
    el.innerHTML = `<svg width="${R * 2}" height="${R * 2}" viewBox="0 0 ${R * 2} ${R * 2}">${WEDGES.map((w) => { const [x, y] = lab(w); return `<path class="nw-wedge" data-w="${w.id}" d="${wedge(w.a[0] * D, w.a[1] * D)}"><title>${w.name}</title></path><g transform="translate(${x} ${y})" class="nw-ico"><path d="${w.icon}"/></g><text x="${x}" y="${y + 17}" class="nw-t">${w.name}</text>`; }).join('')}
      <circle cx="${R}" cy="${R}" r="22" class="nw-hub" data-w="close"><title>Close</title></circle><text x="${R}" y="${R + 4}" class="nw-t nw-hubt" data-w="close">✕</text></svg>`;
    document.body.appendChild(el);
    el.addEventListener('pointerdown', (ev) => {
      const t = ev.target.closest('[data-w]'); if (!t) return;
      ev.preventDefault(); ev.stopPropagation();
      const id = t.dataset.w;
      if (id === 'close') { show(false); return; }
      if (id !== 'rewind') push();
      drag = { id, x: ev.clientX, y: ev.clientY, moved: false, n: hist.length };
      lastX = ev.clientX; lastY = ev.clientY; el.setPointerCapture(ev.pointerId); el.classList.add('down');
    });
    el.addEventListener('pointermove', (ev) => {
      if (!drag) return;
      const dx = ev.clientX - lastX, dy = ev.clientY - lastY; lastX = ev.clientX; lastY = ev.clientY;
      if (Math.abs(ev.clientX - drag.x) + Math.abs(ev.clientY - drag.y) > 3) drag.moved = true;
      if (!drag.moved) return;
      if (drag.id === 'zoom') { const f = Math.exp(dy * 0.006); if (V3() && V3().active()) V3().navZoom(f); else W().api.zoomFactor(1 / f); }
      else if (drag.id === 'pan') { if (V3() && V3().active()) V3().navPan(dx, dy); else { const v = W().view; v.cx -= dx / v.scale; v.cy += dy / v.scale; W().refreshAll && W().refreshAll(); } }
      else if (drag.id === 'orbit') V3().navOrbit(dx, dy);
      else if (drag.id === 'rewind') { const step = Math.round((ev.clientX - drag.x) / 24); const idx = Math.max(0, Math.min(hist.length - 1, drag.n - 1 + step)); if (hist[idx]) put(hist[idx]); }
    });
    const up = (ev) => {
      if (!drag) return;
      if (drag.id === 'rewind' && !drag.moved) { const h = hist.pop(); if (h) put(h); else W().log('No earlier view to go back to.', 'muted'); }
      if (drag.id === 'rewind' && drag.moved) hist.length = Math.max(0, Math.min(hist.length, drag.n - 1 + Math.round((ev.clientX - drag.x) / 24)));
      drag = null; el.classList.remove('down');
    };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    document.addEventListener('mousemove', (ev) => {   // the wheel only trails the pointer once the pointer leaves it
      if (!on || drag || !track) return;
      const r = el.getBoundingClientRect(), cx = r.left + R, cy = r.top + R, d = Math.hypot(ev.clientX - cx, ev.clientY - cy);
      if (d > R - 2) { const k = (d - (R - 2)) / d; place(cx + (ev.clientX - cx) * k + R - 12, cy + (ev.clientY - cy) * k + R - 12); }
    });
    document.addEventListener('keydown', (ev) => { if (on && ev.key === 'Escape') show(false); }, true);
  }
  function place(x, y) { el.style.left = (x - R + 12) + 'px'; el.style.top = (y - R + 12) + 'px'; }
  function show(v) {
    if (!el) build();
    on = v === undefined ? !on : !!v; el.hidden = !on;
    if (on) { const r = document.querySelector('#viewport').getBoundingClientRect(); place(r.left + r.width / 2, r.top + r.height / 2); W().log('Steering wheel on: drag a wedge to zoom, pan or orbit; Esc or ✕ closes it.', 'muted'); }
    const b = document.querySelector('#navbar [data-cmd="STEERINGWHEEL"]'); if (b) b.classList.toggle('on', on);
  }
  window.NavWheel = { show, isOn: () => on, history: () => hist.length };
  if (typeof Commands !== 'undefined') {
    Commands.defs.STEERINGWHEEL = [function* () { show(); }, 'Shows or hides the steering wheel (zoom, rewind, pan, orbit)'];
    Commands.aliases = Commands.aliases || {}; Commands.aliases.SW = 'STEERINGWHEEL'; Commands.aliases.NAVSWHEEL = 'STEERINGWHEEL';
  }
})();
