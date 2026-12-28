// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* 4 Views: Top, Front, Right and 3D together, or one large drawing area. This file holds the commands, the button in the status bar and the
 * choice on the Start tab; the views themselves are drawn by view3d.js (setSplit). The names of the views are only on the screen, never in a print. */
(function () {
  'use strict';
  const W = () => window.WebCAD, V = () => window.View3D, KINDS = { 4: '4 Views', 3: 'Top, Front and 3D', '2H': 'Top above Front', '2V': 'Front beside 3D' }, SAY = { 4: 'Four: Equal', 3: 'Three: Right', '2H': 'Two: Horizontal', '2V': 'Two: Vertical' };
  const inLayout = () => !!(W() && W().api && W().api.inLayout && W().api.inLayout());
  const sync = () => { const b = document.querySelector('#viewsBtn'); if (b) b.classList.toggle('on', !!(V() && V().split)); };
  /* kind: '4', '3', '2H', '2V', or null for one view */
  function show(kind, log = (...a) => W().log(...a)) {
    if (inLayout()) { log('This is a sheet. MVIEW puts views of the model on it; the 4 Views are for the Model tab.', 'hint'); return false; }
    log(kind ? `${SAY[kind]} (${KINDS[kind]}). A click in a view makes it the one you work in. Double-click an empty place to make it large.` : 'Single: one view.', 'muted');
    const ok = !V() || V().setSplit(kind); sync(); return ok;
  }
  const ask = (type, prompt, o = {}) => ({ type, prompt, ...o });
  function* VPORTS(api, preset) {
    const word = { SINGLE: null, 1: null, NORMAL: null, 2: '2V', '2H': '2H', '2V': '2V', 3: '3', '3H': '3', '3V': '3', 4: '4' }; let p = String(preset || '').toUpperCase();
    if (!(p in word)) {
      const cur = V() && V().split, a = yield ask('keyword', `Views of the model [Single/2H/2V/3/4/Large/Fit/Keep in line] <${cur ? 'Single' : '4'}>`, { options: ['Single', '2H', '2V', '3', '4', 'Large', 'Fit', 'Keep in line'], default: { option: cur ? 'Single' : '4' } });
      if (!a || !a.option) return; p = a.option.toUpperCase();
    }
    if (p === 'LARGE' || p === 'FIT' || p === 'KEEP IN LINE') {
      if (!V().split) { api.log('There is only one view. VPORTS 4 shows four.', 'hint'); return; }
      if (p === 'LARGE') V().enlarge(); else if (p === 'FIT') V().fitViews(); else { const on = V().setLink(!V().split.link); api.log(on ? 'Top, Front and Right move and zoom together, so they stay in line.' : 'Every view moves and zooms by itself.', 'muted'); }
      return;
    }
    show(word[p], api.log);
  }
  function* FOURVIEWS(api) { show(V().split ? null : '4', api.log); }
  Object.assign(Commands.defs, {
    VPORTS: [VPORTS, 'Shows the model in one, two, three or four views at once; makes one large, fits all, or keeps Top, Front and Right in line'],
    FOURVIEWS: [FOURVIEWS, 'Switches between 4 Views (Top, Front, Right and 3D together) and one large drawing area'],
  });

  /* ---------- the button in the status bar: a click switches, a right-click shows the other choices ---------- */
  function menu(btn) {
    let m = document.getElementById('viewsMenu'); if (!m) { m = document.createElement('div'); m.id = 'viewsMenu'; m.className = 'popmenu'; document.body.appendChild(m); }
    const s = V().split, k = s ? s.kind : '', items = [['One view', !s, () => show(null)], ...['4', '3', '2V', '2H'].map((x) => [KINDS[x], k === x, () => show(x)]), null, ['Fit all views, in line', false, () => { if (s) V().fitViews(); }], ['Keep Top, Front and Right in line', !!(s && s.link), () => { if (s) V().setLink(!s.link); }], ['3D follows the drawing', W().S.live3d !== false, () => W().submit('LIVE3D:' + (W().S.live3d !== false ? 'OFf' : 'ON'))], null, ['Ask at every start', !W().S.startViews, () => remember('')], ['Always start with one view', W().S.startViews === '1', () => remember('1')], ['Always start with 4 Views', W().S.startViews === '4', () => remember('4')]];
    m.replaceChildren(...items.map((it) => { const d = document.createElement('div'); if (!it) { d.className = 'msep'; return d; } d.className = 'mitem' + (it[1] ? ' on' : ''); const i = document.createElement('span'), t = document.createElement('span'); i.className = 'ico'; i.textContent = it[1] ? '✓' : ''; t.textContent = it[0]; d.append(i, t); d.onclick = () => { m.style.display = 'none'; it[2](); }; return d; }));
    m.style.display = 'block'; const r = btn.getBoundingClientRect(); m.style.left = Math.max(4, Math.min(window.innerWidth - m.offsetWidth - 4, r.left)) + 'px'; m.style.top = Math.max(4, r.top - m.offsetHeight - 2) + 'px';
    setTimeout(() => document.addEventListener('pointerdown', function h(ev) { if (!m.contains(ev.target)) { m.style.display = 'none'; document.removeEventListener('pointerdown', h, true); } }, true), 0);
  }
  const btn = document.querySelector('#viewsBtn'); if (btn) btn.oncontextmenu = (ev) => { ev.preventDefault(); menu(btn); };

  /* ---------- the choice on the Start tab ---------- */
  function remember(how) { W().S.startViews = how; if (W()._int.saveSettings) W()._int.saveSettings(); }
  /* the pictures on the two cards: a simple bracket, worked out here */
  const X = 100, Y = 64, H = 16, WALL = 22, TOP = 56, C = { x: 64, y: 32, r: 16, h: 30, b: 8 };
  const poly = (pts, fill) => `<path d="M${pts.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join('L')}Z" fill="${fill}" stroke="#20303c" stroke-width=".7" stroke-linejoin="round"/>`;
  function solid(ox, oy, k) {
    const P = (x, y, z) => [ox + k * (x + y) * 0.7071, oy - k * (-x + y + 2 * z) * 0.4082], el = (z, r, fill) => { const c = P(C.x, C.y, z); return `<ellipse cx="${c[0].toFixed(1)}" cy="${c[1].toFixed(1)}" rx="${(r * k).toFixed(1)}" ry="${(r * k * 0.577).toFixed(1)}" fill="${fill}" stroke="#20303c" stroke-width=".7"/>`; };
    const a = P(C.x, C.y, H), b = P(C.x, C.y, C.h), r = C.r * k;
    return poly([P(WALL, 0, H), P(X, 0, H), P(X, Y, H), P(WALL, Y, H)], '#e8edf2') + poly([P(0, 0, 0), P(X, 0, 0), P(X, 0, H), P(WALL, 0, H), P(WALL, 0, TOP), P(0, 0, TOP)], '#aebccb') + poly([P(X, 0, 0), P(X, Y, 0), P(X, Y, H), P(X, 0, H)], '#cfd8e1')
      + poly([P(WALL, 0, H), P(WALL, Y, H), P(WALL, Y, TOP), P(WALL, 0, TOP)], '#d6dee6') + poly([P(0, 0, TOP), P(WALL, 0, TOP), P(WALL, Y, TOP), P(0, Y, TOP)], '#f3f6f9')
      + `<path d="M${(a[0] - r).toFixed(1)} ${b[1].toFixed(1)}V${a[1].toFixed(1)}A${r.toFixed(1)} ${(r * 0.577).toFixed(1)} 0 0 0 ${(a[0] + r).toFixed(1)} ${a[1].toFixed(1)}V${b[1].toFixed(1)}Z" fill="#b9c6d3" stroke="#20303c" stroke-width=".7"/>` + el(C.h, C.r, '#f3f6f9') + el(C.h, C.b, '#7d8b9a');
  }
  const ink = 'fill="none" stroke="#e6ebf1" stroke-width="1.2"', dash = 'fill="none" stroke="#7fb4d9" stroke-width=".9" stroke-dasharray="3 2"';
  const box = (x, y, w, h, s = ink) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" ${s}/>`;
  const flat = {
    top: (x, y) => box(x, y, X, Y) + `<path d="M${x + WALL} ${y}v${Y}" ${ink}/><circle cx="${x + C.x}" cy="${y + Y - C.y}" r="${C.r}" ${ink}/><circle cx="${x + C.x}" cy="${y + Y - C.y}" r="${C.b}" ${ink}/>`,
    front: (x, y) => `<path d="M${x} ${y}h${WALL}v${TOP - H}h${X - WALL}v${H}h-${X}z" ${ink}/>` + box(x + C.x - C.r, y + TOP - C.h, 2 * C.r, C.h - H) + box(x + C.x - C.b, y + TOP - C.h, 2 * C.b, C.h, dash),
    right: (x, y) => box(x, y, Y, TOP) + `<path d="M${x} ${y + TOP - H}h${Y}" ${ink}/>` + box(x + C.y - C.r, y + TOP - C.h, 2 * C.r, C.h - H) + box(x + C.y - C.b, y + TOP - C.h, 2 * C.b, C.h, dash),
  };
  const word = (x, y, t, on) => `<text x="${x}" y="${y}" font-size="9" font-family="Arial, sans-serif" font-weight="bold" fill="${on ? '#4cc2ff' : '#c6ccd5'}">${t}</text>`;
  const PIC = {
    1: () => `<svg viewBox="0 0 320 180" aria-hidden="true"><rect width="320" height="180" fill="#212830"/>${flat.top(110, 58)}<path d="M20 160v-22M20 160h22" stroke="#7b8794" stroke-width="1.2" fill="none"/></svg>`,
    4: () => `<svg viewBox="0 0 320 180" aria-hidden="true"><rect width="320" height="180" fill="#212830"/>${flat.top(30, 14)}${flat.front(30, 112)}${flat.right(208, 112)}${solid(186, 63, 0.66)}<path d="M160 0v180M0 90h320" stroke="#4a5563" stroke-width="1.5"/><rect x="161" y="1" width="158" height="88" fill="none" stroke="#2aa7e8" stroke-width="1.8"/>${word(6, 12, 'Top')}${word(166, 12, '3D', true)}${word(6, 102, 'Front')}${word(166, 102, 'Right')}</svg>`,
  };
  function cards() {
    const now = (W().S.startViews || (V() && V().split ? '4' : '1')), card = (k, name, text) => `<button type="button" class="st-how${now === k ? ' on' : ''}" data-how="${k}">${PIC[k]()}<span class="st-how-t"><b>${name}</b><span>${text}</span></span></button>`;
    return `<section id="stSecHow"><div class="st-how-head"><h2>How do you want to start?</h2><div class="st-main-sub">You can change this at any time with the 4 Views button in the status bar.</div></div>
      <div class="st-how-grid">${card('1', 'Normal', 'One large drawing area.')}${card('4', '4 Views', 'Top, Front, Right and 3D together. What you draw in one shows in all.')}</div>
      <label class="st-how-keep"><input type="checkbox" id="stHowKeep" checked> Always start this way</label></section>`;
  }
  function bindCards(el, close) {
    el.querySelectorAll('[data-how]').forEach((b) => { b.onclick = () => { remember(el.querySelector('#stHowKeep').checked ? b.dataset.how : ''); close(); if (inLayout()) W().log('The choice counts for the Model tab.', 'muted'); else if ((b.dataset.how === '4') !== !!V().split) show(b.dataset.how === '4' ? '4' : null); }; });
  }
  /* at the start: what was chosen, or the question. A program that drives the page (tests, automation) is not asked. */
  function start() {
    const how = W().S.startViews; if (how === '4') { if (!inLayout()) { V().setSplit('4'); sync(); } return; }
    if (!how && !navigator.webdriver && window.CadoraUX && W()._int.tabCount() === 1 && !W()._int.tab().path) CadoraUX.openStartTab();
  }
  if (document.readyState === 'complete') setTimeout(start, 0); else window.addEventListener('load', () => setTimeout(start, 0));
  window.ModelViews = { cards, bindCards, start, show, remember, sync, KINDS };
})();
