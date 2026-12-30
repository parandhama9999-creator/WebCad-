// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Navigation wheel: a pointer-following wheel (own artwork and wording). Full wheel: Zoom, Rewind, Pan, Orbit,
 * Center, Walk, Look, Up/Down. Basic wheel: the first four. Right-click the wheel to switch between them.
 * Commands: STEERINGWHEEL (full, alias SW, NAVSWHEEL), SWBASIC (basic). Esc or the centre button dismisses it.
 * Drag a wedge: Zoom = drag up/down, Pan = drag any way, Orbit = drag any way (a 2D view switches to a 3D view).
 * Rewind = click to step back through the views the wheel has changed (hold and drag to scrub). */
(() => {
  'use strict';
  const W = () => window.WebCAD, V3 = () => window.View3D;
  let el = null, on = false, hist = [], track = true, drag = null, lastX = 0, lastY = 0;
  const R = 86;
  const snap = () => (V3() && V3().active() ? { k: '3d', s: V3().snapshot() } : { k: '2d', s: { ...W().view } });
  const put = (h) => { if (h.k === '3d' && V3()) V3().restore(h.s); else if (h.k === '2d') { if (V3() && V3().active()) V3().setView('Top', { instant: true }); Object.assign(W().view, h.s); W().refreshAll && W().refreshAll(); } W().api.redraw && W().api.redraw(); };
  const thumb = () => {   // a small picture of the view as it is now
    const c = document.createElement('canvas'); c.width = 96; c.height = 60; const x = c.getContext('2d');
    x.fillStyle = '#1c222b'; x.fillRect(0, 0, 96, 60);
    try { for (const id of is3() ? ['#cv3d', '#cv3dov'] : ['#cv']) { const src = document.querySelector(id); if (src && src.width && !src.hidden) x.drawImage(src, 0, 0, src.width, src.height, 0, 0, 96, 60); } } catch (e) { /* blank thumbnail */ }
    return c.toDataURL('image/jpeg', 0.6);
  };
  let strip = null;
  const showStrip = (sel) => {
    if (!strip) { strip = document.createElement('div'); strip.id = 'navWheelStrip'; document.body.appendChild(strip); }
    const list = hist.slice(-6), off = hist.length - list.length;
    strip.innerHTML = list.map((h, i) => `<div class="nws-th${off + i === sel ? ' on' : ''}" data-i="${off + i}" style="background-image:url(${h.img})"><span>${off + i + 1}</span></div>`).join('') || '<div class="nws-empty">No earlier views</div>';
    const r = el.getBoundingClientRect(); strip.style.display = 'flex';
    const w = strip.offsetWidth; strip.style.left = Math.max(4, Math.min(innerWidth - w - 4, r.left + R - w / 2)) + 'px'; strip.style.top = Math.max(4, r.top - 74) + 'px';
  };
  const hideStrip = () => { if (strip) strip.style.display = 'none'; };
  const push = () => { hist.push({ ...snap(), img: thumb() }); if (hist.length > 40) hist.shift(); };
  const wedge = (a0, a1) => { const p = (a, r) => [R + r * Math.cos(a), R + r * Math.sin(a)]; const [x0, y0] = p(a0, R - 2), [x1, y1] = p(a1, R - 2), [x2, y2] = p(a1, 24), [x3, y3] = p(a0, 24); return `M${x0} ${y0}A${R - 2} ${R - 2} 0 0 1 ${x1} ${y1}L${x2} ${y2}A24 24 0 0 0 ${x3} ${y3}Z`; };
  const D = Math.PI / 180;
  const ICON = {
    zoom: 'M-5 -1a4 4 0 118 0a4 4 0 01-8 0M2 2l4 4', rewind: 'M-6 0l5-4v8zM1 0l5-4v8z', pan: 'M-5 0h10M0 -5v10M-5 0l2-2M-5 0l2 2M5 0l-2-2M5 0l-2 2M0 -5l-2 2M0 -5l2 2M0 5l-2-2M0 5l2-2',
    orbit: 'M-6 0a6 3 -30 1012 0a6 3 -30 10-12 0M0 0h.1', center: 'M-5 0h10M0 -5v10M-3 -3h6v6h-6z', walk: 'M1 -5a1 1 0 100 .1M1 -3l-2 4 3 2-1 4M-1 1l-3 1M2 -1l3 2',
    look: 'M-6 0q6 -6 12 0q-6 6 -12 0M0 0h.1', updown: 'M0 -6v12M-3 -3l3 -3 3 3M-3 3l3 3 3 -3',
  };
  const WEDGES_FULL = [
    { id: 'zoom', name: 'Zoom', a: [-112.5, -67.5] }, { id: 'walk', name: 'Walk', a: [-67.5, -22.5], d3: true }, { id: 'rewind', name: 'Rewind', a: [-22.5, 22.5] },
    { id: 'look', name: 'Look', a: [22.5, 67.5], d3: true }, { id: 'pan', name: 'Pan', a: [67.5, 112.5] }, { id: 'updown', name: 'Up/Down', a: [112.5, 157.5], d3: true },
    { id: 'orbit', name: 'Orbit', a: [157.5, 202.5] }, { id: 'center', name: 'Center', a: [202.5, 247.5] },
  ];
  const WEDGES_BASIC = [
    { id: 'zoom', name: 'Zoom', a: [-135, -45] }, { id: 'rewind', name: 'Rewind', a: [-45, 45] }, { id: 'pan', name: 'Pan', a: [45, 135] }, { id: 'orbit', name: 'Orbit', a: [135, 225] },
  ];
  let mode = 'full';
  const WEDGES = () => (mode === 'full' ? WEDGES_FULL : WEDGES_BASIC);
  const is3 = () => !!(V3() && V3().active());
  function build() {
    el = document.createElement('div'); el.id = 'navWheel'; el.hidden = true; document.body.appendChild(el);
    render();
    el.addEventListener('contextmenu', (ev) => { ev.preventDefault(); mode = mode === 'full' ? 'basic' : 'full'; render(); W().log(`Navigation wheel: ${mode} wheel.`, 'muted'); });
    wire();
  }
  function render() {
    const lab = (w) => { const m = (w.a[0] + w.a[1]) / 2 * D; return [R + 52 * Math.cos(m), R + 52 * Math.sin(m)]; };
    el.innerHTML = `<svg width="${R * 2}" height="${R * 2}" viewBox="0 0 ${R * 2} ${R * 2}">${WEDGES().map((w) => { const [x, y] = lab(w); return `<path class="nw-wedge${w.d3 ? ' nw-3d' : ''}" data-w="${w.id}" d="${wedge(w.a[0] * D, w.a[1] * D)}"><title>${w.name}</title></path><g transform="translate(${x} ${y})" class="nw-ico"><path d="${ICON[w.id]}"/></g><text x="${x}" y="${y + 17}" class="nw-t">${w.name}</text>`; }).join('')}
      <circle cx="${R}" cy="${R}" r="22" class="nw-hub" data-w="close"><title>Close</title></circle><text x="${R}" y="${R + 4}" class="nw-t nw-hubt" data-w="close">✕</text></svg>`;
  }
  function wire() {
    el.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0) return;
      const t = ev.target.closest('[data-w]'); if (!t) return;
      ev.preventDefault(); ev.stopPropagation();
      const id = t.dataset.w;
      if (id === 'close') { show(false); return; }
      if ((id === 'walk' || id === 'look' || id === 'updown') && !is3()) { W().log('Walk, Look and Up/Down work in 3D views.', 'muted'); return; }
      if (id !== 'rewind') push();
      drag = { id, x: ev.clientX, y: ev.clientY, moved: false, n: hist.length };
      lastX = ev.clientX; lastY = ev.clientY; el.setPointerCapture(ev.pointerId); el.classList.add('down');
      if (id === 'rewind') showStrip(-1);
    });
    el.addEventListener('pointermove', (ev) => {
      if (!drag) return;
      const dx = ev.clientX - lastX, dy = ev.clientY - lastY; lastX = ev.clientX; lastY = ev.clientY;
      if (Math.abs(ev.clientX - drag.x) + Math.abs(ev.clientY - drag.y) > 3) drag.moved = true;
      if (!drag.moved) return;
      if (drag.id === 'zoom') { const f = Math.exp(dy * 0.006); if (V3() && V3().active()) V3().navZoom(f); else W().api.zoomFactor(1 / f); }
      else if (drag.id === 'pan') { if (V3() && V3().active()) V3().navPan(dx, dy); else { const v = W().view; v.cx -= dx / v.scale; v.cy += dy / v.scale; W().refreshAll && W().refreshAll(); } }
      else if (drag.id === 'orbit') V3().navOrbit(dx, dy);
      else if (drag.id === 'walk') V3().navWalk(dx, dy);
      else if (drag.id === 'look') V3().navLook(dx, dy);
      else if (drag.id === 'updown') V3().navUpDown(dy);
      else if (drag.id === 'rewind') {
        const t = document.elementFromPoint(ev.clientX, ev.clientY), th = t && t.closest && t.closest('.nws-th');
        const idx = th ? +th.dataset.i : -1; drag.sel = idx;
        if (idx >= 0 && hist[idx]) { put(hist[idx]); showStrip(idx); }
      }
    });
    const up = (ev) => {
      if (!drag) return;
      if (drag.id === 'center') {   // release over the model to make that point the centre of the view
        const r = document.querySelector('#viewport').getBoundingClientRect();
        if (is3()) V3().navCenter(ev.clientX, ev.clientY);
        else { const v = W().view; v.cx += (ev.clientX - r.left - r.width / 2) / v.scale; v.cy -= (ev.clientY - r.top - r.height / 2) / v.scale; W().refreshAll && W().refreshAll(); }
      }
      if (drag.id === 'rewind' && !drag.moved) { const h = hist.pop(); if (h) put(h); else W().log('No earlier view to go back to.', 'muted'); }
      if (drag.id === 'rewind') hideStrip();
      if (drag.id === 'rewind' && drag.moved && drag.sel >= 0) hist.length = drag.sel;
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
  function show(v, m) {
    if (m) mode = m;
    if (!el) build(); else render();
    on = v === undefined ? !on : !!v; el.hidden = !on;
    if (on) { const r = document.querySelector('#viewport').getBoundingClientRect(); place(r.left + r.width / 2, r.top + r.height / 2); W().log('Navigation wheel on: drag a wedge to zoom, pan or orbit; Esc or ✕ closes it.', 'muted'); }
    const b = document.querySelector('#navbar [data-cmd="STEERINGWHEEL"]'); if (b) b.classList.toggle('on', on);
  }
  window.NavWheel = { show, dirs: () => hist.map((h) => (h.s && h.s.dir) || null), thumbs: () => hist.map((h) => h.img), mode: () => mode, isOn: () => on, history: () => hist.length };
  if (typeof Commands !== 'undefined') {
    Commands.defs.SWBASIC = [function* () { show(undefined, 'basic'); }, 'Shows the basic navigation wheel (zoom, rewind, pan, orbit)'];
    Commands.defs.STEERINGWHEEL = [function* () { show(undefined, 'full'); }, 'Shows or hides the full navigation wheel (zoom, rewind, pan, orbit, center, walk, look, up/down)'];
    Commands.aliases = Commands.aliases || {}; Commands.aliases.SW = 'STEERINGWHEEL'; Commands.aliases.NAVSWHEEL = 'STEERINGWHEEL';
  }
})();
