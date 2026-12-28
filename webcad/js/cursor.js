// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* The cursor of the drawing area, one for the 2D view, the layouts and the 3D view: its shape, colour, line width, dashes and the size of its pick box.
 * The settings are kept with the other settings (S.cursorStyle, cursorAuto, cursorColor, cursorWidth, cursorDash, pickBox, crossSize). */
(function () {
  'use strict';
  const STYLES = { cross: 'Crosshair with box', plain: 'Crosshair without box', dot: 'Crosshair with centre dot', arrow: 'Arrow', axes: 'Crosshair in the colours of the axes' };
  const NAMES = { red: '#ff0000', yellow: '#ffff00', green: '#00ff00', cyan: '#00ffff', blue: '#0080ff', magenta: '#ff00ff', orange: '#ff9000', white: '#ffffff', black: '#000000' };
  const AXES = { x: '#ff5a5a', y: '#4fdc5f', z: '#5aa2ff' }, MODEL = '#212830', PAPER = '#ffffff';
  const isColor = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c), int = (v, lo, hi, d) => (Number.isFinite(+v) && v !== null && v !== '' ? Math.max(lo, Math.min(hi, Math.round(+v))) : d);
  /* what is stored may come from an older version or be damaged: only known values are used */
  const norm = (S) => ({ style: Object.hasOwn(STYLES, S.cursorStyle) ? S.cursorStyle : 'cross', color: S.cursorAuto === false && isColor(S.cursorColor) ? S.cursorColor : null, width: int(S.cursorWidth, 1, 3, 1), dash: S.cursorDash === true, box: int(S.pickBox, 4, 40, 10), size: int(S.crossSize, 1, 100, 5) });
  const lum = (c) => { const f = (i) => { const v = parseInt(c.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(1) + 0.7152 * f(3) + 0.0722 * f(5); };
  const contrast = (a, b) => { const p = lum(a), q = lum(b); return (Math.max(p, q) + 0.05) / (Math.min(p, q) + 0.05); };
  const auto = (bg) => (lum(bg) > 0.4 ? '#1d232b' : '#ffffff');
  /* a colour that would vanish in this background (white on paper) gives way to the automatic one */
  const seen = (c, bg) => (c && contrast(c, bg) >= 1.35 ? c : auto(bg));
  /* o: { x, y, w, h (of the view, in pixels), S, pick (objects are asked for), point (a point is asked for), bg, axes: [[dx, dy, 'x'|'y'|'z']] } */
  function draw(g, o) {
    const n = norm(o.S), col = seen(n.color, o.bg), W = Math.max(o.w, o.h), arm = n.size >= 100 ? W * 2 : W * n.size / 100, half = n.box / 2, off = n.width % 2 ? 0.5 : 0, x = Math.round(o.x) + off, y = Math.round(o.y) + off;
    g.save(); g.setLineDash([]); g.lineCap = 'butt'; g.lineWidth = n.width; g.strokeStyle = g.fillStyle = col;
    const box = () => { g.setLineDash([]); g.strokeStyle = col; g.beginPath(); g.rect(x - half, y - half, n.box, n.box); g.stroke(); };
    if (n.style === 'arrow') {
      const k = 1 + (n.width - 1) * 0.3; g.beginPath(); [[0, 0], [0, 17], [4.6, 13], [8, 20], [11, 18.6], [7.6, 11.8], [13, 11.8]].forEach(([a, b], i) => (i ? g.lineTo(x + a * k, y + b * k) : g.moveTo(x, y))); g.closePath(); g.lineJoin = 'round';
      g.strokeStyle = auto(col); g.lineWidth = 2; g.stroke(); g.fill(); if (o.pick) { g.lineWidth = n.width; box(); } g.restore(); return;
    }
    if (!o.pick) {
      const dirs = n.style === 'axes' && o.axes && o.axes.length ? o.axes.map(([dx, dy, k]) => [dx, dy, seen(AXES[k], o.bg)]) : [[1, 0, col], [0, 1, col]], gap = n.style === 'plain' ? 0 : half; if (n.dash) g.setLineDash([7, 5]);
      for (const [dx, dy, c] of dirs) { const l = Math.hypot(dx, dy); if (l < 1e-9) continue; const u = dx / l, v = dy / l; g.strokeStyle = c; g.beginPath(); for (const s of [1, -1]) if (arm > gap) { g.moveTo(x + s * u * gap, y + s * v * gap); g.lineTo(x + s * u * arm, y + s * v * arm); } g.stroke(); }
      if (n.style === 'dot') { g.beginPath(); g.arc(x, y, 1.2 + n.width * 0.8, 0, Math.PI * 2); g.fill(); }
    }
    if (o.pick || (!o.point && (n.style === 'cross' || n.style === 'axes'))) box();
    g.restore();
  }
  /* how near an object has to be to be picked, in pixels: the box, and a pixel more */
  const reach = (S) => norm(S).box / 2 + 1;

  const W = () => window.WebCAD, req = (type, prompt, o = {}) => ({ type, prompt, ...o }), keep = () => { const w = W(); if (w._int && w._int.saveSettings) w._int.saveSettings(); w._int.render(); };
  function* CURSORSTYLE(api) {
    const S = api.S, words = { Box: 'cross', Plain: 'plain', Dot: 'dot', Arrow: 'arrow', aXes: 'axes' }, now = Object.keys(words).find((k) => words[k] === norm(S).style);
    const r = yield req('keyword', `Cursor style [${Object.keys(words).join('/')}/Width/Lines/Settings] <${now}>`, { options: [...Object.keys(words), 'Width', 'Lines', 'Settings'], default: { option: now } }), o = r && r.option; if (!o) return;
    if (o === 'Settings') { W()._int.openSettingsTab(4); return; }
    if (o === 'Width') { const v = yield req('number', `Line width of the cursor in pixels (1-3) <${norm(S).width}>`, { default: norm(S).width }); if (typeof v !== 'number' || !isFinite(v)) return; S.cursorWidth = int(v, 1, 3, 1); keep(); api.log(`Cursor line width: ${S.cursorWidth}.`); return; }
    if (o === 'Lines') { const v = yield req('keyword', `Lines of the cursor [Solid/Dashed] <${norm(S).dash ? 'Dashed' : 'Solid'}>`, { options: ['Solid', 'Dashed'], default: { option: norm(S).dash ? 'Dashed' : 'Solid' } }); if (!v || !v.option) return; S.cursorDash = v.option === 'Dashed'; keep(); api.log(`Cursor lines: ${v.option.toLowerCase()}.`); return; }
    S.cursorStyle = words[o]; keep(); api.log(`Cursor: ${STYLES[S.cursorStyle]}.`);
  }
  function* CURSORCOLOR(api) {
    const S = api.S, cur = norm(S).color, r = yield req('string', `Cursor colour: Auto, Red, Yellow, Green, Cyan, Blue, Magenta, Orange, White, Black or #RRGGBB <${cur || 'Auto'}>`, { default: cur || 'Auto' }); if (typeof r !== 'string') return;
    const t = r.trim().toLowerCase(), c = Object.hasOwn(NAMES, t) ? NAMES[t] : isColor(t) ? t : null;
    if (t === 'auto' || t === 'a') { S.cursorAuto = true; keep(); api.log('Cursor colour: automatic.'); } else if (c) { S.cursorAuto = false; S.cursorColor = c; keep(); api.log(`Cursor colour: ${r.trim()}.`); } else api.log(`"${r.trim()}" is not a colour. Type a name from the list, or # and six digits such as #ff9000.`, 'err');
  }
  function* PICKBOX(api) {
    const cur = norm(api.S).box, v = yield req('number', `Size of the pick box in pixels (4-40) <${cur}>`, { default: cur }); if (typeof v !== 'number' || !isFinite(v)) return;
    api.S.pickBox = int(v, 4, 40, 10); keep(); api.log(`Pick box: ${api.S.pickBox} pixels. Objects that touch it are picked.`);
  }
  if (typeof Commands !== 'undefined') { Object.assign(Commands.defs, { CURSORSTYLE: [CURSORSTYLE, 'Style of the cursor in the 2D and 3D views: crosshair with a box, plain, with a dot, arrow or in the colours of the axes; line width, dashes'], CURSORCOLOR: [CURSORCOLOR, 'Colour of the cursor in the 2D and 3D views, automatic or any colour'], PICKBOX: [PICKBOX, 'Size of the pick box of the cursor, in pixels'] }); Object.assign(Commands.aliases, { CURSOR: 'CURSORSTYLE' }); }

  /* the settings window: the fields change a picture of the cursor, on a dark and on a light ground */
  const field = (k) => document.querySelector(`#dlgSettings [data-set="${k}"]`);
  function preview() {
    const c = document.querySelector('#dsCursor'); if (!c || !field('cursorStyle')) return; const g = c.getContext('2d'), w = c.width / 2, h = c.height, val = (k) => { const f = field(k); return f.type === 'checkbox' ? f.checked : f.value; };
    const S = { cursorStyle: val('cursorStyle'), cursorAuto: val('cursorAuto'), cursorColor: val('cursorColor'), cursorWidth: val('cursorWidth'), cursorDash: val('cursorDash'), pickBox: val('pickBox'), crossSize: Math.max(12, Math.min(45, +val('crossSize') || 5)) };
    [MODEL, PAPER].forEach((bg, i) => { g.save(); g.beginPath(); g.rect(i * w, 0, w, h); g.clip(); g.fillStyle = bg; g.fillRect(i * w, 0, w, h); draw(g, { x: (i + 0.5) * w, y: h / 2, w, h, S, bg, axes: [[1, 0, 'x'], [0, -1, 'y']] }); g.restore(); });
  }
  document.addEventListener('input', (ev) => { const k = ev.target && ev.target.dataset && ev.target.dataset.set; if (!k || !/^(cursor|pickBox|crossSize)/.test(k)) return; if (k === 'cursorColor') field('cursorAuto').checked = false; preview(); });
  window.CadoraCursor = { STYLES, NAMES, MODEL, PAPER, norm, draw, reach, seen, auto, preview };
})();
