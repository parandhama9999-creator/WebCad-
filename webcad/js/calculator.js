// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* The calculator: normal and scientific. It works while a command runs; its result can go to the command line or into the text that is
 * being written, and distances, angles, coordinates, lengths and areas can be taken from the drawing. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root && root.document) { root.Calc = api; api.panel(root); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const HALF = Math.PI / 180, UNIT = { deg: HALF, rad: 1, grad: Math.PI / 200 };
  const near = (v) => { const r = Math.round(v); return Math.abs(v - r) < 1e-12 * Math.max(1, Math.abs(v)) ? r : v; };
  /* n! also for halves (gamma function) */
  function fact(n) {
    if (Number.isInteger(n)) { if (n < 0) throw new Error('No factorial of a negative number'); if (n > 170) throw new Error('The number is too large'); let f = 1; for (let i = 2; i <= n; i++) f *= i; return f; }
    const g = (z) => { if (z < 0.5) return Math.PI / (Math.sin(Math.PI * z) * g(1 - z)); z -= 1; const C = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7]; let x = C[0]; for (let i = 1; i < 9; i++) x += C[i] / (z + i); const t = z + 7.5; return Math.sqrt(2 * Math.PI) * Math.pow(t, z + 0.5) * Math.exp(-t) * x; };
    return g(n + 1);
  }
  const whole = (v, what) => { if (!Number.isInteger(v) || v < 0) throw new Error(`${what} needs whole numbers`); return v; };
  const choose = (n, k) => { whole(n, 'nCr'); whole(k, 'nCr'); if (k > n) return 0; k = Math.min(k, n - k); let r = 1; for (let i = 1; i <= k; i++) r = r * (n - k + i) / i; return Math.round(r); };
  const arrange = (n, k) => { whole(n, 'nPr'); whole(k, 'nPr'); if (k > n) return 0; let r = 1; for (let i = 0; i < k; i++) r *= n - i; return r; };

  /* env: { angle: 'deg' | 'rad' | 'grad', ans, mem, lookup(name) } */
  function evaluate(src, env = {}) {
    const s = String(src).replace(/[×✕]/g, '*').replace(/[÷∕]/g, '/').replace(/[−–]/g, '-').replace(/π/g, ' pi ').replace(/√/g, ' sqrt ').replace(/∛/g, ' cbrt ').replace(/²/g, '^2').replace(/³/g, '^3').replace(/⁻¹/g, '^(-1)').replace(/[′’]/g, "'").replace(/[″”]/g, '"');
    const U = UNIT[env.angle] || HALF; let i = 0;
    const ws = () => { while (/\s/.test(s[i] || '')) i++; return s[i]; }, fail = (m) => { throw new Error(m || 'This cannot be calculated'); };
    const trig = (f) => (x) => near(f(x * U)), arc = (f) => (x) => { const v = f(x) / U; if (Number.isNaN(v)) fail('No such angle'); return v; };
    const FN = {
      sin: trig(Math.sin), cos: trig(Math.cos), tan: (x) => { if (Math.abs(Math.cos(x * U)) < 1e-15) fail('No tangent at this angle'); return near(Math.tan(x * U)); }, asin: arc(Math.asin), acos: arc(Math.acos), atan: arc(Math.atan),
      sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh, asinh: Math.asinh, acosh: Math.acosh, atanh: Math.atanh, sqrt: (x) => { if (x < 0) fail('No root of a negative number'); return Math.sqrt(x); }, cbrt: Math.cbrt,
      log: (x, b) => { if (!(x > 0)) fail('A logarithm needs a number above 0'); return b == null ? Math.log10(x) : Math.log(x) / Math.log(b); }, ln: (x) => { if (!(x > 0)) fail('A logarithm needs a number above 0'); return Math.log(x); }, log2: (x) => { if (!(x > 0)) fail('A logarithm needs a number above 0'); return Math.log2(x); },
      exp: Math.exp, abs: Math.abs, round: (x, n = 0) => { const k = 10 ** n; return Math.round(x * k) / k; }, floor: Math.floor, ceil: Math.ceil, trunc: Math.trunc, int: Math.trunc, min: Math.min, max: Math.max, sum: (...a) => a.reduce((x, y) => x + y, 0), avg: (...a) => a.reduce((x, y) => x + y, 0) / a.length,
      mod: (a, b) => { if (!b) fail('Division by zero'); return a - b * Math.floor(a / b); }, hyp: Math.hypot, hypot: Math.hypot, atan2: (y, x) => Math.atan2(y, x) / U, root: (x, n) => (x < 0 && n % 2 ? -Math.pow(-x, 1 / n) : Math.pow(x, 1 / n)), ncr: choose, npr: arrange, fact, rad: (x) => x * HALF, deg: (x) => x / HALF, inv: (x) => { if (!x) fail('Division by zero'); return 1 / x; },
    };
    FN.arcsin = FN.asin; FN.arccos = FN.acos; FN.arctan = FN.atan; FN.lg = FN.log;
    let pct = false;
    function atom() {
      const c = ws();
      if (c === '(') { i++; const v = sum(); if (ws() === ')') i++; else if (i < s.length) fail(); return v; }      // a bracket left open at the end is closed
      const num = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(s.slice(i));
      if (num) {
        i += num[0].length; let v = parseFloat(num[0]);
        const dms = /^\s*°\s*(?:(\d+\.?\d*)\s*'\s*)?(?:(\d+\.?\d*)\s*")?/.exec(s.slice(i)); if (dms && !num[2]) { i += dms[0].length; v = (v + (+dms[1] || 0) / 60 + (+dms[2] || 0) / 3600) * HALF / U; }      // 30°, 12°30'15": in the unit that is set
        return v;
      }
      const id = /^[A-Za-z_][A-Za-z0-9_]*/.exec(s.slice(i)); if (!id) fail(i >= s.length ? 'The expression is not finished' : undefined);
      const name = id[0], low = name.toLowerCase(); i += name.length;
      if (Object.prototype.hasOwnProperty.call(FN, low)) {
        if (ws() === '(') { i++; const a = [sum()]; while (ws() === ',' || s[i] === ';') { i++; a.push(sum()); } if (ws() === ')') i++; else if (i < s.length) fail(); return FN[low](...a); }
        return FN[low](low === 'sqrt' || low === 'cbrt' ? power() : signed());      // sin 30
      }
      if (low === 'pi') return Math.PI; if (name === 'e') return Math.E; if (low === 'ans') return env.ans || 0; if (name === 'M' || low === 'mem') return env.mem || 0;
      if (env.lookup) { const v = env.lookup(name); if (typeof v === 'number') return v; }
      return fail(`"${name}" is not known`);
    }
    function post() { let v = atom(); for (;;) { const c = ws(); if (c === '!') { i++; v = fact(v); pct = false; } else if (c === '%' && !/^%\s*[\d(.A-Za-z]/.test(s.slice(i))) { i++; v /= 100; pct = true; } else return v; } }
    function power() { const v = post(); if (ws() === '^') { i++; pct = false; const r = Math.pow(v, signed()); if (Number.isNaN(r)) fail('No such power'); return r; } return v; }
    function signed() { const c = ws(); if (c === '-') { i++; return -signed(); } if (c === '+') { i++; return signed(); } return power(); }
    function product() {
      let v = signed();
      for (;;) {
        const c = ws(), w = /^(mod|ncr|npr)(?![a-z])/i.exec(s.slice(i));
        if (c === '*' && s[i + 1] !== '*') { i++; v *= signed(); pct = false; } else if (c === '/') { i++; const d = signed(); if (!d) fail('Division by zero'); v /= d; pct = false; } else if (c === '%') { i++; v = FN.mod(v, signed()); pct = false; } else if (w) { i += w[0].length; v = FN[w[1].toLowerCase()](v, signed()); pct = false; } else if (c && /[(A-Za-z_\d.]/.test(c)) { if (/[\d.]/.test(c) && /[\d.]\s+$/.test(s.slice(0, i))) fail(); v *= power(); pct = false; } else return v;      // 2pi, 2(3+4)
      }
    }
    function sum() {
      pct = false; let v = product();
      for (;;) { const c = ws(); if (c !== '+' && c !== '-') return v; i++; pct = false; let t = product(); if (pct) t *= v; pct = false; v = c === '+' ? v + t : v - t; }      // 200 + 10 % is 220
    }
    const v = sum(); ws(); if (i < s.length) fail(); if (!Number.isFinite(v)) fail('The result is too large'); return v;
  }
  const show = (v, digits = 12) => { if (Object.is(v, -0)) v = 0; const a = Math.abs(v); if (a && (a >= 1e15 || a < 1e-9)) return v.toExponential(Math.min(10, digits - 1)).replace(/\.?0+e/, 'e').replace('e+', 'e'); return String(+v.toPrecision(digits)); };
  const dms = (v) => { const g = v < 0 ? '-' : ''; let t = Math.round(Math.abs(v) * 360000) / 100; const d = Math.floor(t / 3600); t -= d * 3600; const m = Math.floor(t / 60 + 1e-9); return `${g}${d}°${m}'${+(t - m * 60).toFixed(2)}"`; };

  /* ---------------- the window ---------------- */
  function panel(win) {
    const doc = win.document, KEY = 'cadora-calculator', st = { mode: 'normal', angle: 'deg', hist: [], mem: 0, ans: 0 };
    try { const o = JSON.parse(win.localStorage.getItem(KEY) || '{}'); for (const k of ['mode', 'angle']) if (typeof o[k] === 'string') st[k] = o[k]; if (typeof o.mem === 'number') st.mem = o.mem; if (typeof o.ans === 'number') st.ans = o.ans; if (Array.isArray(o.hist)) st.hist = o.hist.filter((h) => h && typeof h.t === 'string' && typeof h.v === 'number').slice(-50); } catch (e) { /* first time */ }
    const keep = () => { try { win.localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* private window */ } };
    let box = null, inp = null, fresh = false; const $ = (q) => box.querySelector(q);
    const NUM = [['C', 'clear', 'f'], ['⌫', 'back', 'f'], ['%', '%', 'f'], ['÷', '÷', 'o'], ['7'], ['8'], ['9'], ['×', '×', 'o'], ['4'], ['5'], ['6'], ['−', '−', 'o'], ['1'], ['2'], ['3'], ['+', '+', 'o'], ['±', 'sign'], ['0'], ['.'], ['=', 'equal', 'e']];
    const SCI = [['sin', 'sin('], ['cos', 'cos('], ['tan', 'tan('], ['(', '('], [')', ')'], ['sin⁻¹', 'asin('], ['cos⁻¹', 'acos('], ['tan⁻¹', 'atan('], ['x²', '^2'], ['xʸ', '^'], ['ln', 'ln('], ['log', 'log('], ['eˣ', 'exp('], ['10ˣ', '10^('], ['x³', '^3'], ['√', 'sqrt('], ['∛', 'cbrt('], ['ʸ√x', 'root('], ['n!', '!'], ['1/x', 'inv'], ['π', 'π'], ['e', 'e'], ['|x|', 'abs('], ['EXP', 'e+'], [',', ','], ['sinh', 'sinh('], ['cosh', 'cosh('], ['tanh', 'tanh('], ['nCr', ' nCr '], ['nPr', ' nPr ']];
    const MEM = [['MC', 'mc', 'Clear the memory'], ['MR', 'mr', 'Memory into the line'], ['M+', 'm+', 'Add to the memory'], ['M−', 'm-', 'Take from the memory'], ['Ans', 'ans', 'The last result']];
    const PICK = [['Distance', 'dist', 'Two points: their distance'], ['Angle', 'angle', 'Two points: the angle of the line'], ['X', 'x', 'X of a point'], ['Y', 'y', 'Y of a point'], ['Length', 'len', 'Length or perimeter of an object'], ['Area', 'area', 'Area of a closed object']];
    const keyBtn = ([t, a, c]) => `<button type="button" class="ca-key ${c || ''}" data-k="${a || t}">${t}</button>`;
    function build() {
      box = doc.createElement('div'); box.id = 'palCalc'; box.className = 'palette'; box.hidden = true;
      box.innerHTML = `<div class="pal-head"><span>CALCULATOR</span><button class="pal-close" title="Close">×</button></div><div class="pal-body ca">
        <div class="ca-tabs" role="tablist"><button type="button" role="tab" data-mode="normal">Normal</button><button type="button" role="tab" data-mode="scientific">Scientific</button><select id="caAngle" aria-label="Unit of angles" title="Unit of angles"><option value="deg">Degrees</option><option value="rad">Radians</option><option value="grad">Gons</option></select></div>
        <div id="caHist" class="ca-hist" aria-label="Calculations before"></div>
        <input id="caIn" class="ca-in" type="text" autocomplete="off" spellcheck="false" aria-label="Expression" placeholder="0">
        <div id="caOut" class="ca-out" aria-live="polite"></div>
        <div class="ca-row ca-mem">${MEM.map(([t, a, n]) => `<button type="button" class="ca-key f" data-k="${a}" title="${n}">${t}</button>`).join('')}</div>
        <div class="ca-keys"><div id="caSci" class="ca-sci">${SCI.map(keyBtn).join('')}</div><div class="ca-num">${NUM.map(keyBtn).join('')}</div></div>
        <div class="ca-cap">From the drawing</div><div class="ca-row">${PICK.map(([t, a, n]) => `<button type="button" class="btn" data-pick="${a}" title="${n}">${t}</button>`).join('')}</div>
        <div class="ca-cap">The result</div><div class="ca-row"><button type="button" class="btn primary" data-do="line" title="Puts the result on the command line, or into the text being written">Use it</button><button type="button" class="btn" data-do="copy">Copy</button><button type="button" class="btn" data-do="in">mm → inch</button><button type="button" class="btn" data-do="mm">inch → mm</button><button type="button" class="btn" data-do="dms" title="As degrees, minutes and seconds">° ′ ″</button><button type="button" class="btn" data-do="forget">Clear list</button></div></div>`;
      const near0 = doc.querySelector('.palette'); (near0 ? near0.parentNode : doc.body).append(box); inp = $('#caIn');
      $('.pal-close').onclick = () => toggle(false);
      box.addEventListener('pointerdown', raise);
      box.addEventListener('mousedown', (ev) => { if (ev.target.closest('.ca-key')) ev.preventDefault(); });
      box.addEventListener('keydown', (ev) => { ev.stopPropagation(); if (ev.key === 'Escape') { ev.preventDefault(); if (inp.value) press('clear'); else toggle(false); } });
      inp.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || (ev.key === '=' && !ev.ctrlKey)) { ev.preventDefault(); equal(); } else if (ev.key === 'ArrowUp' && st.hist.length) { ev.preventDefault(); inp.value = st.hist[st.hist.length - 1].t; fresh = false; live(); } else if (ev.key.length === 1 && !ev.ctrlKey && !ev.metaKey) begin(ev.key); });
      inp.addEventListener('input', live);
      box.addEventListener('click', (ev) => {
        const b = ev.target.closest('button'), h = ev.target.closest('.ca-item'); if (h) { insert(show(+h.dataset.v)); return; } if (!b) return;
        if (b.dataset.mode) { st.mode = b.dataset.mode; keep(); look(); inp.focus(); } else if (b.dataset.k) press(b.dataset.k); else if (b.dataset.pick) pick(b.dataset.pick); else if (b.dataset.do) act(b.dataset.do);
      });
      $('#caAngle').onchange = (ev) => { st.angle = ev.target.value; keep(); live(); inp.focus(); };
      look();
    }
    const raise = () => { let z = 30; for (const b of doc.querySelectorAll('.palette, #mtEditor')) if (b !== box) z = Math.max(z, parseInt(win.getComputedStyle(b).zIndex, 10) || 0); if ((parseInt(box.style.zIndex, 10) || 0) <= z) box.style.zIndex = z + 1; };
    const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    function look() {
      box.querySelectorAll('[data-mode]').forEach((b) => { const on = b.dataset.mode === st.mode; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
      $('#caSci').hidden = st.mode !== 'scientific'; $('#caAngle').hidden = st.mode !== 'scientific'; $('#caAngle').value = st.angle; box.classList.toggle('sci', st.mode === 'scientific'); list(); live();
    }
    const list = () => { const h = $('#caHist'); h.innerHTML = st.hist.map((q) => `<div class="ca-item" data-v="${q.v}" title="Click to use ${esc(show(q.v))}"><span>${esc(q.t)} =</span> <b>${esc(show(q.v))}</b></div>`).join(''); h.scrollTop = h.scrollHeight; h.hidden = !st.hist.length; };
    /* the named values of the drawing (PARAMETERS) can be used by name */
    const lookup = (n) => { try { const m = win.Cons && win.WebCAD && Cons.paramValues(win.WebCAD.doc), v = m && (m.get(n) != null ? m.get(n) : m.get(n.toLowerCase())); return typeof v === 'number' ? v : v && typeof v.value === 'number' ? v.value : undefined; } catch (e) { return undefined; } };
    const value = () => evaluate(inp.value, { angle: st.mode === 'scientific' ? st.angle : 'deg', ans: st.ans, mem: st.mem, lookup });
    function live() { const o = $('#caOut'), t = inp.value.trim(); o.classList.remove('bad'); if (!t) { o.textContent = st.mem ? `M = ${show(st.mem)}` : ' '; return; } try { o.textContent = '= ' + show(value()); } catch (e) { o.textContent = ' '; } }
    function equal() {
      const t = inp.value.trim(); if (!t) return null;
      try { const v = +show(value(), 15); if (!st.hist.length || st.hist[st.hist.length - 1].t !== t || show(v) !== t) { if (show(v) !== t) st.hist.push({ t, v }); } st.hist = st.hist.slice(-50); st.ans = v; keep(); list(); inp.value = show(v); fresh = true; live(); return v; }
      catch (e) { const o = $('#caOut'); o.textContent = e.message + '.'; o.classList.add('bad'); return null; }
    }
    /* after a result a number begins a new calculation, a sign goes on with the result */
    function begin(k) { if (fresh && /^[\d.a-zA-Zπ√(]/.test(k)) { inp.value = ''; } fresh = false; }
    function insert(t) { begin(t); inp.focus(); const a = inp.selectionStart, b = inp.selectionEnd; inp.setRangeText(t, a, b, 'end'); live(); }
    function press(k) {
      inp.focus();
      if (k === 'clear') { inp.value = ''; fresh = false; } else if (k === 'back') { fresh = false; const a = inp.selectionStart, b = inp.selectionEnd; if (a !== b) inp.setRangeText('', a, b, 'end'); else if (a > 0) inp.setRangeText('', a - 1, a, 'end'); } else if (k === 'equal') { equal(); return; }
      else if (k === 'sign') { fresh = false; const t = inp.value; inp.value = /^-\((.*)\)$/.test(t) ? t.slice(2, -1) : /^-[\d.]+$/.test(t) ? t.slice(1) : !t ? '-' : /^[\d.]+$/.test(t) ? '-' + t : `-(${t})`; }
      else if (k === 'inv') { fresh = false; inp.value = inp.value.trim() ? `1/(${inp.value.trim()})` : '1/('; } else if (k === 'mc') { st.mem = 0; keep(); } else if (k === 'mr') insert(show(st.mem)); else if (k === 'ans') insert('Ans');
      else if (k === 'm+' || k === 'm-') { const v = inp.value.trim() ? equal() : null; if (v != null) { st.mem = +show(st.mem + (k === 'm+' ? v : -v), 15); keep(); } } else insert(k);
      live();
    }
    const result = () => { if (inp.value.trim()) { const v = equal(); if (v != null) return v; if ($('#caOut').classList.contains('bad')) return null; } return st.ans; };
    function act(k) {
      const W = win.WebCAD; if (k === 'forget') { st.hist = []; keep(); list(); return; }
      const v = result(); if (v == null) return;
      if (k === 'in' || k === 'mm') { inp.value = `${show(v)}${k === 'in' ? '/' : '×'}25.4`; fresh = false; equal(); return; }
      const t = k === 'dms' ? dms(v) : show(v);
      if (k === 'dms') { const o = $('#caOut'); o.textContent = t; o.classList.remove('bad'); return; }
      if (k === 'copy') { const done = () => { $('#caOut').textContent = 'Copied: ' + t; }; if (win.navigator.clipboard) win.navigator.clipboard.writeText(t).then(done, () => { inp.select(); doc.execCommand('copy'); done(); }); else { inp.select(); doc.execCommand('copy'); done(); } return; }
      if (W.textEdit && W.textEdit.active()) { W.textEdit.insert(t); return; }
      const c = doc.getElementById('cmd'); c.focus(); const a = c.selectionStart == null ? c.value.length : c.selectionStart, b = c.selectionEnd == null ? a : c.selectionEnd; c.setRangeText(t, a, b, 'end'); c.dispatchEvent(new Event('input', { bubbles: true }));
    }
    const isPt = (r) => r && typeof r.x === 'number';
    function* TAKE(kind, api) {
      if (kind === 'len' || kind === 'area') {
        const ids = yield { type: 'select', prompt: kind === 'len' ? 'Select objects to add up their lengths' : 'Select closed objects to add up their areas' }; let t = 0, n = 0;
        for (const id of ids || []) { const e = api.get(id), v = e && (kind === 'len' ? Ent.length(e) : areaOf(e)); if (typeof v === 'number' && isFinite(v) && v > 0) { t += v; n++; } }
        if (!n) api.log(kind === 'len' ? 'These objects have no length.' : 'These objects have no area: a circle, a closed polyline, a hatch or a region has one.', 'err'); else insert(show(t, 10));
        return;
      }
      const a = yield { type: 'point', prompt: kind === 'dist' || kind === 'angle' ? 'Specify first point' : 'Specify a point' }; if (!isPt(a)) return;
      if (kind === 'x' || kind === 'y') { insert(show(a[kind], 10)); return; }
      api.preview = (c) => [{ type: 'line', x1: a.x, y1: a.y, x2: c.x, y2: c.y }];
      const b = yield { type: 'point', prompt: 'Specify second point', base: a }; if (!isPt(b)) return;
      insert(show(kind === 'dist' ? Math.hypot(b.x - a.x, b.y - a.y, (b.z || 0) - (a.z || 0)) : (Math.atan2(b.y - a.y, b.x - a.x) / HALF + 360) % 360, 10));
    }
    function areaOf(e) {
      if (e.type === 'circle') return Math.PI * e.r * e.r; if (e.type === 'ellipse') return e.a1 == null ? Math.PI * e.ra * e.rb : null;
      const ring = (p) => { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i].x * q.y - q.x * p[i].y; } return Math.abs(a / 2); };
      if (e.type === 'pline' && e.closed) return ring(Ent.plineFlat ? Ent.plineFlat(e) : e.pts); if (e.type === 'spline' && e.closed) return ring(Ent.splinePts(e));
      if ((e.type === 'hatch' || e.type === 'region') && e.loops) { const l = e.loops.map(ring); return Math.max(...l) * 2 - l.reduce((x, y) => x + y, 0); } return null;
    }
    function pick(kind) {
      const W = win.WebCAD; if (W.textEdit && W.textEdit.active()) { W.api.log('Finish the text first.', 'err'); return; } if (W.busy) { W.api.log('Finish the running command first.', 'err'); return; }
      W.runGen('CALCULATOR', TAKE(kind, W.api));
    }
    function toggle(on) {
      if (!box) build(); const want = on == null ? box.hidden : on; box.hidden = !want;
      if (want) { raise(); if (!box.dataset.placed) { box.dataset.placed = '1'; box.style.left = '24px'; box.style.top = '16px'; } const p = box.parentNode.getBoundingClientRect(); if (box.offsetLeft > p.width - 60) box.style.left = Math.max(0, p.width - box.offsetWidth - 8) + 'px'; if (box.offsetTop + box.offsetHeight > p.height) box.style.top = Math.max(0, p.height - box.offsetHeight - 8) + 'px'; list(); live(); inp.focus(); inp.select(); } else if (win.WebCAD && win.WebCAD.textEdit && win.WebCAD.textEdit.active()) win.WebCAD.textEdit.focus(); else { const c = doc.getElementById('cmd'); if (c) c.focus({ preventScroll: true }); }
    }
    win.CalcPanel = { toggle, press, get text() { return inp ? inp.value : ''; }, set text(v) { if (!box) build(); inp.value = v; fresh = false; live(); }, equal };
  }
  return { evaluate, show, dms, panel };
});
