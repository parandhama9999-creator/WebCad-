// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Cadora — application: view, rendering, input engine, AutoCAD-style UI */
'use strict';

(() => {
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const P = (x, y) => ({ x, y });
  const STORE_DOC = 'webcad.autosave.v1', STORE_SET = 'webcad.settings.v2';
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  /* yes/no question: native dialog in the desktop app, in-app modal in a browser */
  const ask = (msg, okLabel) => {
    if (window.WebCADDesktop) return window.WebCADDesktop.ask(msg, okLabel);
    return new Promise((resolve) => {
      const wrap = document.createElement('div');
      wrap.className = 'askbox-wrap';
      const box = document.createElement('div');
      box.className = 'askbox askbox-confirm';
      box.setAttribute('role', 'alertdialog');
      box.setAttribute('aria-modal', 'true');
      const title = document.createElement('div');
      title.className = 'askbox-title';
      title.textContent = 'Cadora';
      const body = document.createElement('div');
      body.className = 'askbox-msg';
      body.textContent = String(msg);
      const btns = document.createElement('div');
      btns.className = 'askbox-btns';
      const okBtn = document.createElement('button');
      okBtn.className = 'btn primary';
      okBtn.textContent = okLabel || 'OK';
      const cancelBtn = document.createElement('button');
      cancelBtn.className = 'btn';
      cancelBtn.textContent = 'Cancel';
      btns.append(okBtn, cancelBtn);
      box.append(title, body, btns);
      wrap.appendChild(box);

      const close = (value) => {
        document.removeEventListener('keydown', onKey, true);
        wrap.remove();
        const c = document.getElementById('cmd');
        if (c) c.focus();
        resolve(value);
      };
      const onKey = (ev) => {
        if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); close(false); }
        else if (ev.key === 'Enter') { ev.preventDefault(); ev.stopPropagation(); close(true); }
      };
      okBtn.onclick = () => close(true);
      cancelBtn.onclick = () => close(false);
      wrap.addEventListener('mousedown', (ev) => { if (ev.target === wrap) close(false); });
      document.addEventListener('keydown', onKey, true);
      document.body.appendChild(wrap);
      setTimeout(() => okBtn.focus(), 0);
    });
  };
  /* AutoCAD-style save question: Yes saves, No discards, Cancel aborts.
     Resolves 'yes' | 'no' | 'cancel'. */
  const askSave = (msg) => new Promise((resolve) => {
    const wrap = document.createElement('div');
    wrap.className = 'askbox-wrap';
    const box = document.createElement('div');
    box.className = 'askbox askbox-confirm';
    box.setAttribute('role', 'alertdialog');
    box.setAttribute('aria-modal', 'true');
    const title = document.createElement('div');
    title.className = 'askbox-title';
    title.textContent = 'Cadora';
    const body = document.createElement('div');
    body.className = 'askbox-msg';
    body.textContent = String(msg);
    const btns = document.createElement('div');
    btns.className = 'askbox-btns';
    const close = (value) => {
      document.removeEventListener('keydown', onKey, true);
      wrap.remove();
      const c = document.getElementById('cmd');
      if (c) c.focus();
      resolve(value);
    };
    const mk = (label, value, primary) => {
      const b = document.createElement('button');
      b.className = 'btn' + (primary ? ' primary' : '');
      b.textContent = label;
      b.onclick = () => close(value);
      return b;
    };
    const yes = mk('Yes', 'yes', true), no = mk('No', 'no', false), cancel = mk('Cancel', 'cancel', false);
    btns.append(yes, no, cancel);
    box.append(title, body, btns);
    wrap.appendChild(box);
    const onKey = (ev) => {
      if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); close('cancel'); }
      else if (ev.key === 'Enter') { ev.preventDefault(); ev.stopPropagation(); close('yes'); }
    };
    wrap.addEventListener('mousedown', (ev) => { if (ev.target === wrap) close('cancel'); });
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(wrap);
    setTimeout(() => yes.focus(), 0);
  });
  /* text input box (in-app, works the same everywhere) */
  function askText(title, def) {
    return new Promise((resolve) => {
      const wrap = document.createElement('div');
      wrap.className = 'askbox-wrap';
      wrap.innerHTML = `<div class="askbox"><div class="askbox-title"></div><input><div class="askbox-btns"><button class="btn primary" data-ok>OK</button><button class="btn" data-cancel>Cancel</button></div></div>`;
      wrap.querySelector('.askbox-title').textContent = title;
      const inp = wrap.querySelector('input');
      inp.value = def || '';
      document.body.appendChild(wrap);
      const done = (v) => { wrap.remove(); resolve(v); const c = document.getElementById('cmd'); if (c) c.focus(); };
      wrap.querySelector('[data-ok]').onclick = () => done(inp.value);
      wrap.querySelector('[data-cancel]').onclick = () => done(null);
      inp.addEventListener('keydown', (ev) => { ev.stopPropagation(); if (ev.key === 'Enter') done(inp.value); if (ev.key === 'Escape') done(null); });
      setTimeout(() => { inp.focus(); inp.select(); }, 0);
    });
  }

  /* ================================ State ================================ */
  const DEFAULT_OSNAP = { end: true, mid: true, cen: true, gcen: false, quad: true, int: true, node: true, ins: true, per: true, tan: true, nea: false };
  const S = {
    grid: true, snap: false, ortho: false, osnap: true, polar: false, lwt: false, dyn: true, autoDim: false, dimDrive: false,
    ucsIcon: true, viewCube: true, navBar: true, cmdLine: true, cmdAutoHide: true, menuBar: true,
    newUnit: 'mm', gridSize: 10, snapSize: 10, precision: 2, polarInc: 45, crossSize: 5, startViews: '', cursorStyle: 'cross', cursorAuto: true, cursorColor: '#ffff00', cursorWidth: 1, cursorDash: false, pickBox: 10, ltScale: 1,
    osnapModes: { ...DEFAULT_OSNAP },
    textHeight: 2.5, dimHeight: 2.5, offsetDist: 10, filletRadius: 0, chamferDist: 5, polySides: 6, lastRadius: undefined,
    hatchPattern: 'ANSI31', hatchScale: 1, hatchAngle: 0, lastBlock: null, textStyle: 'Standard', dimStyle: 'ISO-25', otrack: true, selCycling: false, t2dEngine: 'rust',
    dynPointer: true, dynDim: true, dynPrompts: true, aperture: 12, isoplane: null,
    uiStyle: 'depth', uiMode: 'dark', view3dQuality: 'enhanced', iconSize: 'large', ribbonState: '',
    plot: { printer: 'pdf', paper: 'ISO A4', orient: 'landscape', area: 'extents', fit: true, scale: '1:1', custom: 1, center: true, mono: false, plotLw: true },
  };
  function applyUiTheme() {
    const root = document.documentElement;
    root.classList.toggle('ui-depth', S.uiStyle !== 'flat');
    root.classList.toggle('ui-light', S.uiMode === 'light');
    root.classList.toggle('icons-m', S.iconSize !== 'small' && S.iconSize !== 'large');
    root.classList.toggle('icons-l', S.iconSize === 'large');
    if (window.View3D && View3D.setQuality) View3D.setQuality(S.view3dQuality === 'standard' ? 'standard' : 'enhanced', true);
  }
  const newLayer = (name, color = 7) => ({ name, color, visible: true, frozen: false, locked: false, plot: true, transp: 0, desc: '', lt: 'CONTINUOUS', lw: 0.25 });
  const newLayout = (name, d) => ({ name, paper: 'ISO A3', orient: 'landscape', ents: [], view: null, init: false, ...(d && Units.imperial(d) ? { paper: 'ANSI B (Tabloid)', unit: 'in' } : {}) });      // unit 'in': the sheet itself is measured in inches
  const emptyDoc = () => ({ layers: [newLayer('0')], entities: [], blocks: {}, currentLayer: '0', nextId: 1 });
  let doc = normalizeDoc0(emptyDoc());
  function normalizeDoc0(d) { d.textStyles = DEFAULT_TEXT_STYLES(); d.dimStyles = DEFAULT_DIM_STYLES(); d.groups = {}; d.layouts = [newLayout('Layout1'), newLayout('Layout2')]; return d; }
  let styleVersion = 0;
  let fileName = 'Drawing1', modified = false;
  const view = { cx: 150, cy: 100, scale: 3 };
  const selection = new Set();
  const autoDimIds = new Set();
  let undoStack = [], redoStack = [];
  let cmd = null, lastCmd = null, lastPoint = null;
  const recentCmds = [];
  let clipboard = [], clipDefs = null;      // the objects, and the definitions they use in their own drawing

  const mouse = { sx: -1, sy: -1, inside: false, raw: P(0, 0) };
  let cursor = P(0, 0), snapHit = null, polarHit = null, hoverId = null, hoverGrip = null;
  let win = null, panDrag = null, gripDrag = null, exportMode = false;

  UI.build($('#ribbonTabs'), $('#ribbonBody'));
  Ent.setBlockSource(() => doc.blocks);
  Ent.setStyleSource(() => ({ textStyles: doc.textStyles, dimStyles: doc.dimStyles }));
  Units.setSource(() => doc);
  /* The linetype scale belongs to the drawing (LTSCALE of a DXF or DWG file); a new drawing begins with the one of its unit */
  let ltNew = 1;
  Object.defineProperty(S, 'ltScale', { enumerable: true, get: () => (doc && doc.ltScale > 0 ? doc.ltScale : ltNew), set: (v) => { if (v > 0 && +v !== S.ltScale) doc.ltScale = +v; } });
  /* Sizes that suit millimetres do not suit inches: grid, text height, offset … are kept once for every kind of unit and change with the drawing */
  function syncUnits() {
    const k = Units.kindOf(doc), was = Units.KINDS[S.unitKind] ? S.unitKind : 'mm', K = Units.KINDS[k].S, keys = Units.KEYS.filter((q) => q !== 'ltScale'); ltNew = K.ltScale;
    if (k !== was) { S.unitSets = { ...S.unitSets, [was]: Object.fromEntries(keys.map((q) => [q, S[q]])) }; for (const q of keys) S[q] = (S.unitSets[k] || K)[q] ?? K[q]; if (Units.imperial() !== /in|ft/.test(was)) { const p = S.plot.paper; S.plot.paper = S.otherPaper || (Units.imperial() ? 'ANSI A (Letter)' : 'ISO A4'); S.otherPaper = p; } S.unitKind = k; S.lastRadius = undefined; Ent.precision = S.precision; }
    if (k !== 'mm' && !Object.hasOwn(doc.dimStyles || {}, S.dimStyle)) S.dimStyle = Object.hasOwn(doc.dimStyles || {}, K.dimStyle) ? K.dimStyle : 'Standard';
    return k !== was;
  }
  const emptySpan = () => Units.KINDS[Units.kindOf(doc)].span / 300;      // the empty drawing on the screen: 330 × 230 mm, 13 × 9 in, …
  const canvas = $('#cv'), ctx = canvas.getContext('2d');
  let W = 0, H = 0, DPR = 1;

  /* ================================ Helpers ================================ */
  const layerOf = (name) => doc.layers.find((l) => l.name === name) || doc.layers[0];
  let space = { mode: 'model' };          // 'model' | 'paper' {li} | 'mspace' {li, vid}
  const curLayout = () => (space.mode === 'model' ? null : doc.layouts[space.li]);
  const curVport = () => { const L = curLayout(); return L && space.mode === 'mspace' ? L.ents.find((e) => e.id === space.vid) : null; };
  const ents = () => (space.mode === 'paper' ? curLayout().ents : doc.entities);
  /* id -> index lookup. A plain find() made every loop over many selected objects quadratic (100 000 objects:
     select all took a minute). A hit is checked against the list, a miss or a stale entry rebuilds the table, so the
     answer is always the same as a search of the list. */
  let idIdx = { arr: null, n: -1, map: null };
  const byId = (id) => {
    const arr = ents();
    if (idIdx.arr === arr && idIdx.map) {
      const i = idIdx.map.get(id);
      if (i !== undefined && i < arr.length && arr[i] && arr[i].id === id) return arr[i];
    }
    const map = new Map();
    for (let i = 0; i < arr.length; i++) { const e = arr[i]; if (e && !map.has(e.id)) map.set(e.id, i); }
    idIdx = { arr, n: arr.length, map };
    const j = map.get(id);
    return j === undefined ? undefined : arr[j];
  };
  const isVpFrozen = (layerName) => { const vp = curVport(); return !!(vp && Array.isArray(vp.vpFrozen) && vp.vpFrozen.includes(layerName)); };
  const isVisible = (e) => { const l = layerOf(e.layer); return !e._refHidden && !e._hidden && l.visible !== false && !l.frozen && !isVpFrozen(e.layer); };   // a reference open in REFEDIT or HIDEOBJECTS is hidden
  const isEditable = (e) => isVisible(e) && !layerOf(e.layer).locked;
  const trueHex = (tc) => (Number.isInteger(tc) && tc >= 0 && tc <= 0xffffff ? '#' + ((tc | 0) & 0xffffff).toString(16).padStart(6, '0') : null);
  const colorIdx = (e) => (e.color != null && e.color !== 0 ? e.color : layerOf(e.layer).color);
  const colorOf = (e) => {
    const tc = e.trueColor != null ? trueHex(e.trueColor) : (e.color == null ? trueHex(layerOf(e.layer).trueColor) : null);
    return tc || ACI[colorIdx(e)] || '#ffffff';
  };
  const ltOf = (e) => e.lt || layerOf(e.layer).lt || 'CONTINUOUS';
  const lwOf = (e) => (e.lw != null ? e.lw : (layerOf(e.layer).lw != null ? layerOf(e.layer).lw : 0.25));
  const bboxCache = new WeakMap();
  const bb = (e) => { const af = Ent.annoFactor(); let c = bboxCache.get(e); if (!c || c.blocks !== doc.blocks || c.sv !== styleVersion || c.af !== af) { c = { b: Ent.bbox(e), blocks: doc.blocks, sv: styleVersion, af }; bboxCache.set(e, c); } return c.b; };
  const geomPrimCache = new WeakMap();
  const geomPrimsOf = (e) => { const af = Ent.annoFactor(); let c = geomPrimCache.get(e); if (!c || c.blocks !== doc.blocks || c.sv !== styleVersion || c.af !== af) { c = { p: Ent.geomPrims(e), blocks: doc.blocks, sv: styleVersion, af }; geomPrimCache.set(e, c); } return c.p; };
  const snapCache = new WeakMap();
  const snapsOf = (e) => { const af = Ent.annoFactor(); let c = snapCache.get(e); if (!c || c.blocks !== doc.blocks || c.sv !== styleVersion || c.af !== af) { c = { s: Ent.snaps(e), blocks: doc.blocks, sv: styleVersion, af }; snapCache.set(e, c); } return c.s; };
  const viewPrimCache = new WeakMap();
  const viewPrimsOf = (e) => { const af = Ent.annoFactor(); let c = viewPrimCache.get(e); if (!c || c.blocks !== doc.blocks || c.sv !== styleVersion || c.af !== af) { c = { p: Ent.viewPrims(e), blocks: doc.blocks, sv: styleVersion, af }; viewPrimCache.set(e, c); } return c.p; };
  const fmt = (n) => Ent.fmt(n);
  const len = (n) => Units.len(n), isNum = (s) => Units.parse(s) != null;      // a length as the drawing writes it; 12, 3/4, 5'6-1/2", 25mm
  const ltName = (k) => k.charAt(0) + k.slice(1).toLowerCase();
  let MAP = { s: 3, tx: 0, ty: 0 };
  const w2s = (p) => P(p.x * MAP.s + MAP.tx, -p.y * MAP.s + MAP.ty);
  const s2w = (x, y) => P((x - MAP.tx) / MAP.s, (MAP.ty - y) / MAP.s);
  const mapFor = (v) => ({ s: v.scale, tx: W / 2 - v.cx * v.scale, ty: H / 2 + v.cy * v.scale });
  function vpMap(Lm, vp) {
    const k = vp.k, px = (vp.x1 + vp.x2) / 2 - vp.cx * k, py = (vp.y1 + vp.y2) / 2 - vp.cy * k;
    return { s: Lm.s * k, tx: px * Lm.s + Lm.tx, ty: -py * Lm.s + Lm.ty };
  }
  const sheetMM = (L) => (L && L.unit === 'in' ? 25.4 : 1);      // millimetres of one unit of the sheet
  function paperSize(L) {      // in units of the sheet
    const u = sheetMM(L); let [pw, ph] = IO.PAPERS[L.paper] || IO.PAPERS['ISO A3']; pw /= u; ph /= u;
    return L.orient === 'portrait' ? [Math.min(pw, ph), Math.max(pw, ph)] : [Math.max(pw, ph), Math.min(pw, ph)];
  }
  function syncMap() {
    if (space.mode === 'model') { MAP = mapFor(view); return; }
    const L = curLayout();
    if (!L.view) { const [pw, ph] = paperSize(L); L.view = { cx: pw / 2, cy: ph / 2, scale: Math.min(W / (pw * 1.12), H / (ph * 1.12)) }; }
    const Lm = mapFor(L.view);
    const vp = curVport();
    MAP = vp ? vpMap(Lm, vp) : Lm;
  }
  /* An object from a damaged or hand-edited file: missing or non-numeric coordinates, a point list that is
     not a list, NaN or infinite numbers. Such objects are left out when a drawing loads (and counted), because one
     of them would otherwise stop zooming, snapping or drawing for the whole drawing. */
  const ENT_NUM = { line: ['x1', 'y1', 'x2', 'y2'], circle: ['cx', 'cy', 'r'], arc: ['cx', 'cy', 'r', 'a1', 'a2'], point: ['x', 'y'], ellipse: ['cx', 'cy', 'ra', 'rb'] };
  const ENT_ARR = { pline: 'pts', spline: 'pts', leader: 'pts', poly3d: 'pts', wipeout: 'pts', hatch: 'loops', region: 'loops', table: 'cells' };
  const loadPtOk = (q) => q && typeof q === 'object' && Number.isFinite(q.x) && Number.isFinite(q.y);
  function entityValid(e) {
    const fin = (v) => typeof v === 'number' && Number.isFinite(v);
    for (const k of Object.keys(e)) if (typeof e[k] === 'number' && !Number.isFinite(e[k])) return false;
    for (const k of ENT_NUM[e.type] || []) if (!fin(e[k])) return false;
    const ak = ENT_ARR[e.type];
    if (ak) {
      if (!Array.isArray(e[ak])) return false;
      if (ak === 'pts' && !e.pts.every((q) => loadPtOk(q) || (Array.isArray(q) && q.every(fin)))) return false;
      if (ak === 'loops' && !e.loops.every((l) => Array.isArray(l) && l.every(loadPtOk))) return false;
    }
    if (e.type === 'solid') {   // a solid needs a triangle mesh (and a 4x4 placement when it has one); without them the 3D view cannot draw it
      const mm = e.mesh, arr = (x) => Array.isArray(x) || ArrayBuffer.isView(x);
      if (!mm || typeof mm !== 'object' || !arr(mm.v) || !arr(mm.t) || mm.v.length % 3 || mm.t.length % 3) return false;
      const nv = mm.v.length / 3;
      for (let i = 0; i < mm.v.length; i++) if (!Number.isFinite(mm.v[i])) return false;
      for (let i = 0; i < mm.t.length; i++) { const k = mm.t[i]; if (!Number.isInteger(k) || k < 0 || k >= nv) return false; }
      if (e.m != null && !(arr(e.m) && e.m.length === 16 && Array.prototype.every.call(e.m, fin))) return false;
      if (e.brep != null && typeof e.brep !== 'string') return false;
    }
    if (e.type === 'table' && (!Array.isArray(e.cols) || !Array.isArray(e.rows) || !e.cols.every(fin) || !e.rows.every(fin))) return false;
    return true;
  }
  let droppedBadObjects = 0, oddBlocks = null;
  const keepValid = (list) => list.filter((e) => { if (e && typeof e === 'object' && entityValid(e)) return true; droppedBadObjects++; return false; });
  function normalizeDoc(d) {
    if (!d || typeof d !== 'object') d = emptyDoc();
    if (!Array.isArray(d.entities)) d.entities = [];
    for (const e of d.entities) if (e && e.type === 'polyline' && Array.isArray(e.pts)) e.type = 'pline';      // PARTTOFORGE wrote stages under a wrong name up to 1.2.183: they were not shown
    d.entities = keepValid(d.entities);
    d.layers = (Array.isArray(d.layers) ? d.layers : []).filter((l) => l && typeof l === 'object').map((l) => ({ ...newLayer(l.name, l.color), ...l }));
    if (!d.layers.some((l) => l.name === '0')) d.layers.unshift(newLayer('0'));
    if (!d.layers.some((l) => l.name === d.currentLayer)) d.currentLayer = '0';
    if (!d.blocks || typeof d.blocks !== 'object' || Array.isArray(d.blocks)) d.blocks = {};
    for (const [name, def] of Object.entries(d.blocks)) {
      if (!def || typeof def !== 'object') delete d.blocks[name];
      else def.ents = Array.isArray(def.ents) ? keepValid(def.ents) : [];
    }
    { const g = Ent.guardBlocks(d.blocks); if (g.loops.length || g.heavy.length) oddBlocks = g; }
    d.textStyles = { ...DEFAULT_TEXT_STYLES(), ...(d.textStyles && typeof d.textStyles === 'object' ? d.textStyles : {}) };
    d.dimStyles = { ...DEFAULT_DIM_STYLES(), ...(d.dimStyles && typeof d.dimStyles === 'object' ? d.dimStyles : {}) };
    if (!d.groups || typeof d.groups !== 'object' || Array.isArray(d.groups)) d.groups = {};
    if (d.constraints) d.constraints = (Array.isArray(d.constraints) ? d.constraints : []).filter((c) => c && typeof c.type === 'string' && Array.isArray(c.refs) && c.refs.length && c.refs.every((r) => r && r.id != null));      // (DCCONVERT wrote incomplete ones up to 1.2.162)
    if (!Array.isArray(d.layouts) || !d.layouts.length) d.layouts = [newLayout('Layout1'), newLayout('Layout2')];
    d.layouts = d.layouts.filter((L) => L && typeof L === 'object').map((L) => {
      const name = String(L.name == null ? 'Layout' : L.name);
      return { ...newLayout(name), ...L, name, ents: Array.isArray(L.ents) ? keepValid(L.ents) : [] };
    });
    if (!d.layouts.length) d.layouts = [newLayout('Layout1'), newLayout('Layout2')];
    return d;
  }

  /* ================================ Command history / prompt ================================ */
  const histEl = $('#cmdHistory');
  let fadeTimer = null;
  function log(msg, cls) {
    const d = document.createElement('div');
    d.textContent = msg;
    if (cls) d.className = cls;
    histEl.appendChild(d);
    while (histEl.childNodes.length > 400) histEl.removeChild(histEl.firstChild);
    histEl.scrollTop = histEl.scrollHeight;
    /* The history stays out of the way: it opens only when asked (F2, the history button or TEXTSCR), never by itself.
       A message that is an error, or a hint that there is something to read, shows just its own line for a few seconds;
       echoes and info lines are only kept in the history. */
    if (histEl.classList.contains('expanded')) return;
    clearTimeout(fadeTimer);
    if (cls === 'err' || cls === 'hint') {
      histEl.classList.add('peek'); histEl.classList.remove('faded');
      fadeTimer = setTimeout(() => { histEl.classList.add('faded'); histEl.classList.remove('peek'); }, 5000);
    } else { histEl.classList.add('faded'); histEl.classList.remove('peek'); }
  }
  /* opens or closes the command history; closed, nothing of it stays on the drawing */
  function showHistory(open = !histEl.classList.contains('expanded')) {
    clearTimeout(fadeTimer); histEl.classList.remove('peek'); histEl.classList.toggle('expanded', open); histEl.classList.toggle('faded', !open);
    if (open) histEl.scrollTop = histEl.scrollHeight;
    syncCmdMini();
  }
  /* a command that lists things says where to read them */
  const listed = (what) => { if (!histEl.classList.contains('expanded')) log(`${what} is in the command history: press F2 to read it.`, 'hint'); };
  /* Auto-minimised command line (S.cmdAutoHide, on by default): while no command is running and
     nothing is typed, the bar shrinks to a small "Command" button so it does not cover the drawing.
     Typing, a running command, F2 history, a click on the button or the mouse over it brings the
     full bar back. Messages still show above the button for a few seconds. */
  const cmdMini = { timer: null, hover: false };
  function cmdLineBusy() {
    const inp = document.getElementById('cmd'), ac = document.getElementById('acList');
    return !!cmd || !!(inp && inp.value) || histEl.classList.contains('expanded') || !!(ac && ac.style.display === 'block');
  }
  function syncCmdMini(now) {
    const wrap = document.getElementById('cmdWrap');
    if (!wrap) return;
    clearTimeout(cmdMini.timer);
    if (!S.cmdAutoHide || cmdLineBusy()) { wrap.classList.remove('mini'); return; }
    if (wrap.classList.contains('mini') || cmdMini.hover) return;   // hovering keeps an open bar open, but does not pop a minimised one up
    const shrink = () => { if (S.cmdAutoHide && !cmdLineBusy() && !cmdMini.hover) wrap.classList.add('mini'); };
    if (now) shrink(); else cmdMini.timer = setTimeout(shrink, 1800);
  }
  function promptText() {
    if (!cmd || !cmd.req) return 'Command';
    const r = cmd.req;
    return r.prompt + (r.options && r.options.length && !/\[[^\]]*\]/.test(r.prompt) ? ` [${r.options.join('/')}]` : '');   // prompts that already list their options are shown as written
  }
  /* prompt text with its options as clickable links. A prompt that already lists its options in
     brackets ("[Position/Flatness/...]") gets those words turned into links in place; otherwise the
     options are added at the end in brackets. */
  function promptHtml(r) {
    const text = String(r.prompt || ''), opts = r.options && r.options.length ? r.options : null;
    if (!opts) return esc(text);
    const link = (o, label) => `<a data-opt="${esc(o)}">${esc(label)}</a>`;
    const find = (w) => { const k = w.trim().toLowerCase(); return k ? opts.find((o) => o.toLowerCase() === k) : null; };
    const re = /\[([^\]]+)\]/g; let m, best = null;
    while ((m = re.exec(text))) {
      const words = m[1].split('/'), hit = words.filter((w) => find(w)).length;
      if (hit && hit >= words.length / 2 && (!best || hit > best.hit)) best = { m: [m[0], m[1]], at: m.index, hit, words };
    }
    if (best) {
      const used = new Set(best.words.map((w) => find(w)).filter(Boolean));
      const inner = best.words.map((w) => { const o = find(w); return o ? link(o, w.trim()) : esc(w); }).join('/');
      const extra = opts.filter((o) => !used.has(o)).map((o) => link(o, o)).join('/');
      return esc(text.slice(0, best.at)) + '[' + inner + (extra ? '/' + extra : '') + ']' + esc(text.slice(best.at + best.m[0].length));
    }
    return `${esc(text)} [${opts.map((o) => link(o, o)).join('/')}]`;
  }
  function updatePrompt() {
    const el = $('#prompt');
    syncCmdMini();
    if (!cmd || !cmd.req) { el.innerHTML = ''; $('#cmd').placeholder = 'Type a command'; return; }
    const r = cmd.req;
    el.innerHTML = `<span class="pname">${esc(cmd.name)}</span> ${promptHtml(r)}:`;
    $('#cmd').placeholder = '';
  }
  $('#prompt').addEventListener('click', (ev) => {
    const a = ev.target.closest('a[data-opt]');
    if (a && cmd && cmd.req) { rec(a.dataset.opt); log(`${promptText()}: ${a.dataset.opt}`, 'muted'); step({ option: a.dataset.opt }); }
  });

  /* ================================ Document mutation ================================ */
  /* Every undo snapshot, autosave and change check serialises the drawing, so associated dimensions
     (DIMREASSOC) are brought up to date here, after a change is complete. */
  const serialize = () => {
    const U = window.WebCADUpdates;
    if (U && U.syncDimAssoc) { U.syncDimAssoc(doc.entities); for (const L of doc.layouts || []) U.syncDimAssoc(L.ents); }
    if (window.HatchEdit || typeof HatchEdit !== 'undefined') { HatchEdit.sync(doc.entities); for (const L of doc.layouts || []) HatchEdit.sync(L.ents); }      // hatches follow their boundary
    return JSON.stringify(doc);
  };
  function setModified(v, restoring = false) {
    if (v && !restoring) {
      const tab = tabs[activeTab];
      tab.revision = (tab.revision || 0) + 1;
    }
    modified = v;
    if (typeof tabs !== 'undefined' && tabs[activeTab]) tabs[activeTab].modified = v;
    $('#docTitle').innerHTML = `<b>Cadora</b> &nbsp; ${esc(fileName)}${modified ? ' *' : ''}`;
    document.title = `${fileName}${modified ? '*' : ''} — Cadora`;
    if (typeof renderFileTabs === 'function') renderFileTabs();
    if (window.WebCADDesktop && typeof tabs !== 'undefined') window.WebCADDesktop.setDirty(tabs.some((t) => t.modified));
  }
  function restore(json) {
    const activity = doc && doc.activityLog;   // Activity Insights log is not part of undo snapshots
    doc = normalizeDoc(JSON.parse(json));
    if (activity) Object.defineProperty(doc, 'activityLog', { value: activity, writable: true, configurable: true, enumerable: false });
    selection.clear();
    if (window.View3D && View3D.clearTransient) View3D.clearTransient(true);
    if (space.mode !== 'model' && (!doc.layouts[space.li] || (space.mode === 'mspace' && !doc.layouts[space.li].ents.some((e) => e.id === space.vid)))) space = { mode: 'model' };
    styleVersion++;
    syncMap(); refreshLayoutTabs(); refreshAll();
  }
  /* The undo and redo lists hold the drawing before a change (as text), and views: { view, length: 0 } is where the user was looking from
     before the view was changed. So U goes back through both, in the order in which they happened. */
  const UNDO_MAX_ENTRIES = 200, UNDO_MAX_CHARS = 64 * 1024 * 1024;      // for the differences; the newest state is always kept whole (js/history.js)
  const trimUndo = () => UndoList.trim(undoStack, UNDO_MAX_ENTRIES, UNDO_MAX_CHARS);
  const trimRedo = () => UndoList.trim(redoStack, UNDO_MAX_ENTRIES, UNDO_MAX_CHARS);
  function pushUndo(snap) {
    markView();      // a view change that has just been made comes first
    docTick++;
    UndoList.push(undoStack, snap);
    trimUndo();
    redoStack = [];
    setModified(true);
  }
  /* Autosave: settings are written immediately; the (potentially large) drawing is written after a
     short debounce, and always flushed before the page is hidden or unloaded. A full or disabled
     storage area is reported instead of being swallowed, because the recovery copy then stops
     updating and the user must save manually. */
  let autosaveTimer = null, pendingDoc = null, lastSavedDoc = null, autosaveOk = true, autosaveWarned = false;
  function idbDocOp(mode, val) {
    return new Promise((resolve) => {
      if (typeof indexedDB === 'undefined') { resolve(mode === 'get' ? null : false); return; }
      try {
        const req = indexedDB.open('webcad_autosave_db', 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('docs')) db.createObjectStore('docs');
        };
        req.onerror = () => resolve(mode === 'get' ? null : false);
        req.onsuccess = () => {
          try {
            const db = req.result;
            const tx = db.transaction('docs', mode === 'put' ? 'readwrite' : 'readonly');
            const st = tx.objectStore('docs');
            const op = mode === 'put' ? st.put(val, STORE_DOC) : st.get(STORE_DOC);
            op.onerror = () => { db.close(); resolve(mode === 'get' ? null : false); };
            op.onsuccess = () => { const res = op.result; db.close(); resolve(mode === 'put' ? true : (typeof res === 'string' ? res : null)); };
          } catch (e) { resolve(mode === 'get' ? null : false); }
        };
      } catch (e) { resolve(mode === 'get' ? null : false); }
    });
  }
  const idbDocPut = (json) => idbDocOp('put', json);
  const idbDocGet = () => idbDocOp('get');
  function noteStorageError(err) {
    autosaveOk = false;
    if (autosaveWarned) return;
    autosaveWarned = true;
    const full = err && (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED' || err.code === 22 || err.code === 1014);
    log(`Autosave failed: ${full ? 'browser storage is full' : 'browser storage is unavailable'}. Changes are no longer saved automatically — use SAVE (Ctrl+S) or save a .wcad.json copy.`, 'err');
    const st = document.getElementById('status');
    if (st && !st.querySelector('.autosave-warn')) {
      const w = document.createElement('span');
      w.className = 'autosave-warn';
      w.title = 'Automatic saving to browser storage failed. Save the drawing with Ctrl+S.';
      w.textContent = '⚠ Autosave off';
      st.appendChild(w);
    }
  }
  function clearStorageWarning() {
    autosaveOk = true;
    const w = document.querySelector('#status .autosave-warn');
    if (w) w.remove();
  }
  function flushAutosave() {
    if (autosaveTimer !== null) { clearTimeout(autosaveTimer); autosaveTimer = null; }
    const json = pendingDoc; pendingDoc = null;
    if (json == null) return;
    if (window.WebCADDesktop) {
      try { localStorage.removeItem(STORE_DOC); } catch (e) { /* ignore */ }
      lastSavedDoc = json;
      if (!autosaveOk) clearStorageWarning();
      return;
    }
    try {
      if (json !== lastSavedDoc) { localStorage.setItem(STORE_DOC, json); lastSavedDoc = json; }
      if (!autosaveOk) { clearStorageWarning(); log('Autosave is working again.', 'muted'); }
    } catch (err) {
      try { localStorage.removeItem(STORE_DOC); } catch (e2) { /* ignore */ }
      idbDocPut(json).then((ok) => {
        if (ok) {
          lastSavedDoc = json;
          if (!autosaveOk) { clearStorageWarning(); log('Autosave is working again.', 'muted'); }
        } else noteStorageError(err);
      });
    }
  }
  function autosave(serialized) {
    try { localStorage.setItem(STORE_SET, JSON.stringify(S)); }
    catch (err) {
      try { localStorage.removeItem(STORE_DOC); localStorage.setItem(STORE_SET, JSON.stringify(S)); }
      catch (err2) { noteStorageError(err2); }
    }
    if (!serialized && blockEdit()) return;
    pendingDoc = serialized || serialize();
    if (autosaveTimer === null) autosaveTimer = setTimeout(flushAutosave, 300);
  }
  function markDirty() { docEditTick++; if (cmd) cmd.dirty = true; }
  function recordChange(fn) {
    if (cmd) cancelCommand();
    const snap = serialize();
    fn();
    if (window.Cons && !Cons.afterEdit(doc, snap)) { restore(snap); return; }
    const next = serialize();   // serialize once and reuse it for the undo entry and the autosave copy
    if (next !== snap) {
      pushUndo(snap);
      if (!blockEdit()) autosave(next);   // block editor contents are not the drawing
      if (window.CadoraUX) CadoraUX.logActivity('Edit', 'Modified objects/properties');
    }
    refreshAll();
  }
  window.addEventListener('beforeunload', (ev) => {
    flushAutosave();
    if (modified && !autosaveOk) { ev.preventDefault(); ev.returnValue = ''; }
  });
  window.addEventListener('pagehide', flushAutosave);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushAutosave(); });
  const ANNO_NEW = new Set(['text', 'mtext', 'dim', 'leader', 'hatch']);
  function addEntity(e) {
    const t = { ...e };
    if (cmd && cmd.plane && !cmd.keepSrcPlane && !t.plane && t.type !== 'solid' && t.type !== 'helix') t.plane = JSON.parse(JSON.stringify(cmd.plane));
    // a dimension on a plane of its own follows an object only when that object lies on the same plane
    if (t.type === 'dim' && t.assoc) { const same = (id) => { const o = byId(id), flat = (x) => !Ent.hasPlane(x) || Ent.isRaised(x) || Commands.rises(x); return !!o && ((JSON.stringify(o.plane || null) === JSON.stringify(t.plane || null) && !Commands.rises(o)) || (flat(o) && flat(t) && !(window.View3D && View3D.active()))); }; if (Object.values(t.assoc).some((q) => q && q.id != null && !same(q.id))) delete t.assoc; }
    if (S.annoNew && !(cmd && cmd.keepSrcPlane) && ANNO_NEW.has(t.type) && t.anno == null && !(t.type === 'hatch' && t.grad)) t.anno = true;
    t.id = doc.nextId++;
    if (!t.layer) t.layer = doc.currentLayer;
    if (t.color === undefined && doc.curColor != null) t.color = doc.curColor;
    if (t.lt === undefined && doc.curLt) t.lt = doc.curLt;
    if (t.ltScale === undefined && doc.curLtScale != null && doc.curLtScale !== 1) t.ltScale = doc.curLtScale;
    if (t.lw === undefined && doc.curLw != null) t.lw = doc.curLw;
    for (const k of ['color', 'lt', 'lw', 'ltScale']) if (t[k] === undefined || t[k] === null || (k === 'ltScale' && t[k] === 1)) delete t[k];
    ents().push(t);
    if (S.autoDim && cmd && cmd.name !== 'GRIP' && (t.type === 'line' || t.type === 'circle' || t.type === 'arc' || t.type === 'pline')) {
      autoDimIds.add(t.id);
      if (autoDimIds.size > 12) autoDimIds.delete(autoDimIds.values().next().value);
    }
    markDirty();
    return t;
  }
  let tpTab = 'Draw';
  const TOOL_GROUPS = {
    Draw: [['Line', 'LINE'], ['Polyline', 'PLINE'], ['Circle', 'CIRCLE'], ['Arc', 'ARC'], ['Rectangle', 'RECTANG'], ['Polygon', 'POLYGON'], ['Ellipse', 'ELLIPSE'], ['Spline', 'SPLINE'], ['Hatch', 'HATCH'], ['Point', 'POINT'], ['Multiline text', 'MTEXT'], ['Single-line text', 'TEXT']],
    Modify: [['Move', 'MOVE'], ['Copy', 'COPY'], ['Rotate', 'ROTATE'], ['Scale', 'SCALE'], ['Mirror', 'MIRROR'], ['Offset', 'OFFSET'], ['Trim', 'TRIM'], ['Extend', 'EXTEND'], ['Fillet', 'FILLET'], ['Chamfer', 'CHAMFER'], ['Stretch', 'STRETCH'], ['Array', 'ARRAY'], ['Explode', 'EXPLODE'], ['Erase', 'ERASE']],
    Annotate: [['Linear dimension', 'DIMLINEAR'], ['Aligned dimension', 'DIMALIGNED'], ['Radius', 'DIMRADIUS'], ['Diameter', 'DIMDIAMETER'], ['Angular', 'DIMANGULAR'], ['Multileader', 'MLEADER'], ['Tolerance', 'TOLERANCE'], ['Table', 'TABLE']],
  };
  function buildToolPalette() {
    const tabs = [...Object.keys(TOOL_GROUPS), 'Blocks'];
    if (!tabs.includes(tpTab)) tpTab = 'Draw';
    $('#tpTabs').innerHTML = tabs.map((t) => `<button data-t="${t}" class="${t === tpTab ? 'on' : ''}">${t}</button>`).join('');
    const items = tpTab === 'Blocks' ? Object.keys(doc.blocks || {}).filter((n) => !n.startsWith('*')).sort().map((n) => [n, 'INSERT:' + n]) : TOOL_GROUPS[tpTab];
    $('#tpList').innerHTML = items.length ? items.map(([l, c]) => `<button data-c="${esc(c)}">${esc(l)}</button>`).join('') : '<div class="muted small">No blocks in this drawing.</div>';
  }
  $('#tpTabs').addEventListener('click', (ev) => { const b = ev.target.closest('button[data-t]'); if (b) { tpTab = b.dataset.t; buildToolPalette(); } });
  $('#tpList').addEventListener('click', (ev) => { const b = ev.target.closest('button[data-c]'); if (b) startCommand(b.dataset.c); });
  let oopsBuf = null;
  function oops() {
    if (!oopsBuf || !oopsBuf.length) { log('Nothing to restore: no objects were erased.', 'muted'); return; }
    const back = oopsBuf; oopsBuf = null;
    const have = new Set(ents().map((x) => x && x.id));
    recordChange(() => { back.forEach((x) => { if (!have.has(x.id)) ents().push(x); }); });
    log(`${back.length} object(s) restored.`);
  }
  function removeEntity(id) {
    const i = ents().findIndex((e) => e.id === id);
    if (i >= 0) { ents().splice(i, 1); selection.delete(id); markDirty(); }
  }
  /* erase many at once: one pass over the list instead of one search per object (50 000 objects: 15 s -> instant) */
  function removeEntities(ids) {
    const set = new Set(ids), arr = ents();
    if (cmd && cmd.name === 'ERASE') { const gone = arr.filter((x) => x && set.has(x.id)).map((x) => Ent.clone(x)); if (gone.length) oopsBuf = gone; }   // OOPS brings these back
    let w = 0;
    for (let i = 0; i < arr.length; i++) if (!(arr[i] && set.has(arr[i].id))) arr[w++] = arr[i];
    const n = arr.length - w;
    arr.length = w;
    set.forEach((id) => selection.delete(id));
    if (n) markDirty();
  }
  function replaceEntity(id, e) {
    const arr = ents(), hit = byId(id);
    const i = hit ? arr.indexOf(hit) : -1;
    if (i >= 0) { arr[i] = { ...e, id }; markDirty(); }
  }
  function undo() {
    // inside a command that has its own Undo option (LINE, COPY, PLINE ...): take back only its last step
    if (cmd && cmd.req && Array.isArray(cmd.req.options) && cmd.req.options.includes('Undo')) { log(`${promptText()}: Undo`, 'muted'); step({ option: 'Undo' }); return; }
    if (cmd) cancelCommand();
    markView(); dropStale(undoStack);
    if (!undoStack.length) { log('Nothing to undo.'); return; }
    const top = undoStack[undoStack.length - 1], snap = top.view ? undoStack.pop() : UndoList.take(undoStack);
    if (snap.view) { const now = viewNow(); if (showView(snap.view)) { redoStack.push({ view: now, length: 0, joined: snap.joined }); if (!snap.joined) log('Undo: view.'); } if (snap.joined) undo(); return; }      // the view went along with a change of the drawing: both go back together
    UndoList.push(redoStack, serialize()); trimRedo();
    restore(snap);
    setModified(true); autosave(); log('Undo.');
  }
  function redo() {
    if (cmd) cancelCommand();
    markView(); dropStale(redoStack);
    if (!redoStack.length) { log('Nothing to redo.'); return; }
    const top = redoStack[redoStack.length - 1], snap = top.view ? redoStack.pop() : UndoList.take(redoStack), rest = () => { const t = redoStack[redoStack.length - 1]; if (t && t.view && t.joined) redo(); };
    if (snap.view) { const now = viewNow(); if (showView(snap.view)) { undoStack.push({ view: now, length: 0, joined: snap.joined }); if (!snap.joined) log('Redo: view.'); } rest(); return; }
    UndoList.push(undoStack, serialize()); trimUndo();
    restore(snap);
    setModified(true); autosave(); log('Redo.'); rest();
  }

  /* what objects need besides themselves: blocks (with the blocks inside them), layers, linetypes, text styles and dimension styles */
  function defsUsed(list) {
    const out = { blocks: {}, layers: {}, textStyles: {}, dimStyles: {}, linetypes: {} }, lts = { ...((doc.dxfMeta || {}).linetypes || {}), ...(doc.linetypes || {}) };
    /* no handles, and no codes that point at records of the other drawing */
    const copy = (o) => JSON.parse(JSON.stringify(o, (k, v) => (k === '_dxfHandle' || k === '_codes' || k === '_raw' || k === '_tstyleHandle' || k === '_annot' ? undefined : v)));
    const lt = (n) => { if (n && Object.hasOwn(lts, n)) out.linetypes[n] = copy(lts[n]); };
    const textStyle = (n) => { if (n && Object.hasOwn(doc.textStyles, n) && !Object.hasOwn(out.textStyles, n)) out.textStyles[n] = copy(doc.textStyles[n]); };
    const walk = (e) => {
      const l = e.layer && doc.layers.find((x) => x.name === e.layer); if (l && !Object.hasOwn(out.layers, l.name)) { out.layers[l.name] = copy(l); lt(l.lt); }
      lt(e.lt); textStyle(e.style); textStyle(e.tstyle);
      if (e.dimstyle && Object.hasOwn(doc.dimStyles, e.dimstyle) && !Object.hasOwn(out.dimStyles, e.dimstyle)) { const s = out.dimStyles[e.dimstyle] = copy(doc.dimStyles[e.dimstyle]); textStyle(s.tstyle); }
      if (e.type === 'insert' && Object.hasOwn(doc.blocks, e.name) && !Object.hasOwn(out.blocks, e.name)) { out.blocks[e.name] = copy(doc.blocks[e.name]); (doc.blocks[e.name].ents || []).forEach(walk); }
      const pic = e.type === 'dim' && e._pic && e._pic.name; if (pic && Object.hasOwn(doc.blocks, pic) && !Object.hasOwn(out.blocks, pic)) { out.blocks[pic] = copy(doc.blocks[pic]); (doc.blocks[pic].ents || []).forEach(walk); }      // the picture of an imported dimension
    };
    list.forEach(walk); return out;
  }
  /* adds the definitions this drawing does not have; what it has under the same name stays. Returns a function that takes them back. */
  function bringDefs(defs) {
    const had = { blocks: doc.blocks, layers: doc.layers, textStyles: doc.textStyles, dimStyles: doc.dimStyles, linetypes: doc.linetypes }, kept = [], C = (o) => JSON.parse(JSON.stringify(o)); if (!defs) return Object.assign(() => {}, { names: {} });
    const more = (k) => { const own = doc[k] || {}, add = Object.keys(defs[k]).filter((n) => !Object.hasOwn(own, n)); if (add.length) doc[k] = { ...own, ...Object.fromEntries(add.map((n) => [n, C(defs[k][n])])) }; };
    const bare = (d) => JSON.stringify([d.base, (d.ents || []).map(({ id, ...e }) => e)], (k, v) => (k === '_dxfHandle' || k === '_codes' || k === '_raw' || k === '_tstyleHandle' || k === '_annot' ? undefined : v));
    /* blocks without a name of their own (*D12, *U3 ...) are numbered in every drawing: another one under the same number gets a free number */
    const names = {}; for (const n of Object.keys(defs.blocks)) if (n[0] === '*' && Object.hasOwn(doc.blocks, n) && bare(doc.blocks[n]) !== bare(defs.blocks[n])) { const a = n.replace(/\d+$/, ''); let i = 1; while (Object.hasOwn(doc.blocks, a + i) || Object.hasOwn(defs.blocks, a + i) || Object.values(names).includes(a + i)) i++; names[n] = a + i; }
    if (Object.keys(names).length) { const to = (e) => { if (e.type === 'insert' && names[e.name]) e.name = names[e.name]; if (e._pic && names[e._pic.name]) e._pic.name = names[e._pic.name]; }, b = C(defs.blocks); for (const q of Object.values(b)) (q.ents || []).forEach(to); defs = { ...defs, blocks: Object.fromEntries(Object.entries(b).map(([n, q]) => [names[n] || n, q])) }; }
    for (const n of Object.keys(defs.blocks)) if (Object.hasOwn(doc.blocks, n) && bare(doc.blocks[n]) !== bare(defs.blocks[n])) kept.push(n);
    const lay = Object.values(defs.layers).filter((l) => !doc.layers.some((x) => x.name.toLowerCase() === l.name.toLowerCase())); if (lay.length) doc.layers = [...doc.layers, ...lay.map(C)];
    ['blocks', 'textStyles', 'dimStyles', 'linetypes'].forEach(more);
    const lts = doc.dxfMeta && Object.keys(defs.linetypes).filter((n) => !Object.hasOwn(doc.dxfMeta.linetypes || {}, n)); if (lts && lts.length) doc.dxfMeta.linetypes = { ...(doc.dxfMeta.linetypes || {}), ...Object.fromEntries(lts.map((n) => [n, C(defs.linetypes[n])])) };
    if (kept.length) log(`Block ${kept.map((n) => `"${n}"`).join(', ')} is already in this drawing with other contents: the definition of this drawing is used.`, 'hint');
    styleVersion++;
    return Object.assign(() => { Object.assign(doc, had); if (had.linetypes === undefined) delete doc.linetypes; styleVersion++; }, { names });
  }

  /* ================================ Command API ================================ */
  const api = {
    S,
    preview: null,
    highlight: [],
    add: addEntity,
    remove: removeEntity,
    removeMany: removeEntities,
    replace: replaceEntity,
    get: (id) => { if (cmd && cmd.edges && cmd.edges[id]) return cmd.edges[id]; const e = byId(id); return e ? Ent.clone(e) : null; },      // cmd.edges: edges of solids standing in as objects (3D dimensions)
    editable: (id) => { const e = byId(id); return !!e && isEditable(e); },
    visibleEntities: () => ents().filter(isVisible),
    allEntities: () => ents(),
    allLayers: () => doc.layers,
    layer: (n) => layerOf(n),
    layerExists: (n) => doc.layers.some((l) => l.name === n),
    addLayer: (n, color = 7) => { const l = newLayer(n, color); doc.layers.push(l); markDirty(); return l; },
    currentLayer: () => doc.currentLayer,
    ucsTurn: () => (cmd && cmd.ground ? 0 : ucsAng()),      // a sketch or a tilted plane has its own axes
    setCurrentLayer: (n) => { doc.currentLayer = n; },
    removeLayers: (names) => { doc.layers = doc.layers.filter((l) => !names.includes(l.name)); },
    markDirty,
    setClipboard: (ents) => { clipboard = ents.map((e) => Ent.clone(e)); clipDefs = defsUsed(clipboard); },
    bringDefs: () => bringDefs(clipDefs),
    getClipboard: () => clipboard.map((e) => Ent.clone(e)),
    log,
    zoomExtents, zoomWindow, zoomFactor: (f) => zoomAt(W / 2, H / 2, f), get zoom() { return zoomCmd; },
    blocks: () => doc.blocks,
    defineBlock: (name, def) => { doc.blocks = { ...doc.blocks, [name]: def }; markDirty(); },
    pxToWorld: (px) => px / MAP.s,
    pickAt: (p, editableOnly) => pickAt(p, editableOnly),
    /* TRIM / EXTEND: the fence path or crossing window being dragged right now, in world units */
    dragFence: () => {
      if (window.View3D && View3D.active() && View3D.dragPicks) return View3D.dragPicks();
      if (!win || !win.fence) return null;
      if (win.drag) return win.path.length > 1 ? { fence: win.path.map(([x, y]) => s2w(x, y)) } : null;
      return Math.hypot(mouse.sx - win.sx, mouse.sy - win.sy) > 6 ? { rect: [s2w(win.sx, win.sy), s2w(mouse.sx, mouse.sy)] } : null;
    },
    viewRect: () => { const a = s2w(0, 0), b = s2w(W, H); return { x1: a.x, y1: b.y, x2: b.x, y2: a.y }; },
    showHatchPanel: (on) => { if (!on) editHatchId = null; $('#palHatch').hidden = !on; if (on) syncHatchPanel(); },
    openHatchEditor: (id) => setTimeout(() => openHatchEditor(id), 0),
    editAttributes: (id) => setTimeout(() => editAttributes(id), 0),
    reorder: (ids, where) => {
      const L = ents(), set = new Set(ids);
      const moved = L.filter((e) => set.has(e.id)), rest = L.filter((e) => !set.has(e.id));
      const keepVp = rest.filter((e) => e.type === 'vport'), others = rest.filter((e) => e.type !== 'vport');
      const arr = where === 'front' ? [...keepVp, ...others, ...moved] : [...keepVp, ...moved, ...others];
      L.length = 0; arr.forEach((e) => L.push(e)); markDirty();
    },
    groups: () => doc.groups,
    setGroup: (name, ids) => { const g = { ...doc.groups }; if (ids) g[name] = ids.slice(); else delete g[name]; doc.groups = g; markDirty(); },
    setSelection: (ids) => { selection.clear(); ids.forEach((id) => selection.add(id)); },
    download: (name, data, mime) => IO.download(name, data, mime), deliver: (name, data, mime, tell) => IO.deliver(name, data, mime, tell),
    startCommand: (name) => setTimeout(() => startCommand(name), 0),
    switchToModel: () => setSpace({ mode: 'model' }),
    showLayout: (i) => setTimeout(() => { if (doc.layouts[i]) setSpace({ mode: 'paper', li: i }); }, 0),      // once the command is over: changing the space ends a running one
    currentViewport: () => curVport(),
    allLayouts: () => doc.layouts,
    /* the attached drawing as a drawing of its own, with its blocks, layers and styles; once the command is over: another window ends a running one */
    openXrefTab: (name) => setTimeout(() => {
      const def = doc.blocks[name]; if (!def) return; const pre = name + '|', plain = (n) => (n.startsWith(pre) ? n.slice(pre.length) : n), blocks = {}, used = new Set(['0']);
      const own = (list) => list.map((e) => { const c = Ent.clone(e); delete c.id; if (c.type === 'insert') c.name = plain(c.name); used.add(c.layer); return c; });
      const entities = own(def.ents).map((e, i) => ({ ...e, id: i + 1 })); for (const [n, b] of Object.entries(doc.blocks)) if (n.startsWith(pre)) blocks[plain(n)] = { ...b, ents: own(b.ents) };
      const { units, lunits, lprec, ltScale, textStyles, dimStyles } = JSON.parse(JSON.stringify(doc)), layers = doc.layers.filter((l) => used.has(l.name)).map((l) => ({ ...l, visible: true, frozen: false, locked: false }));
      openInNewTab({ ...emptyDoc(), units, lunits, lprec, ltScale, textStyles, dimStyles, layers, blocks, entities, nextId: entities.length + 1 }, `${name} (attached)`); zoomExtents();
      log(`The attached drawing "${name}" is open as a copy (${entities.length} objects). Changes here do not change ${def.xref}: save it and attach it again.`);
    }, 0),
    inLayout: () => space.mode !== 'model',
    currentLayout: () => curLayout(),
    layoutPrintable: () => { const [pw, ph] = paperSize(curLayout()), m = 10 / sheetMM(curLayout()); return { x1: m, y1: m, x2: pw - m, y2: ph - m }; },
    addViewport: (r) => { const vp = addViewportTo(curLayout(), r); markDirty(); return vp; },
  };

  /* ================================ Command engine ================================ */
  function runGen(name, gen, opts = {}) {
    if (cmd) cancelCommand();
    if (window.View3D && View3D.clearTransient) View3D.clearTransient();
    const keepSrcPlane = ['COPY','MIRROR','OFFSET','ARRAYRECT','ARRAYPOLAR','ARRAYPATH','3DARRAY','PASTECLIP','MOVE','ROTATE','SCALE','ALIGN','STRETCH','PASTEBLOCK','PASTESPEC'].includes(name);
    cmd = { name, gen, req: null, snapshot: serialize(), layers: doc.layers.slice(), dirty: false, steps: 0, keepSrcPlane, plane: opts.plane !== undefined ? opts.plane : (window.FeatureMgr ? FeatureMgr.activePlane(name) : undefined) };
    cmd.ground = cmd.plane;   // inside a sketch the drawing commands work on its plane
    api.preview = null; api.highlight = []; api.previewHide = null; api.gripIds = null; if (win && win.fence) win = null;
    if (!opts.silent) log(`Command: ${name}`, 'echo');
    step(undefined);
  }
  let prevIds = [];      // what the last selection of a command was, for the answer P
  function step(val) {
    if (!cmd) return;
    if (cmd.req && cmd.req.type === 'select' && Array.isArray(val) && val.length) prevIds = val.slice();
    let r;
    try { r = cmd.gen.next(val); } catch (err) { console.error(err); log('Error: ' + err.message, 'err'); finishCommand(); return; }
    if (r.done) { finishCommand(); return; }
    commitStep(val && val.option === 'Undo');
    cmd.req = r.value;
    if (cmd.req.type === 'select' && selection.size) {
      const ids = [...selection].filter((id) => byId(id));
      selection.clear();
      log(`Found ${ids.length}`);
      step(ids);
      return;
    }
    updatePrompt(); updateCursor(); updateTooltip(); render();
    if (cmd.req.type === 'mtext') {
      const r = cmd.req, c = cmd;
      openTextEditor({ at: r.at, w: r.w, h: r.h, align: r.align, allowAlign: !!r.allowAlign, raw: r.value || '', font: (Ent.tstyle(S.textStyle) || {}).font, look: TextFmt.defOf({ type: r.allowAlign ? 'mtext' : 'leader', style: S.textStyle }), plane: r.plane || cmd.plane || null }, (v, meta) => {
        if (cmd === c) { if (meta && meta.align) r.align = meta.align; step(v == null ? v : TextFmt.fromModel(trimEnd(meta.model), TextFmt.defOf({ type: r.allowAlign ? 'mtext' : 'leader', style: S.textStyle })).text); }
      });
    }
  }
  /* every step of a command that changed the drawing is its own undo step (each LINE segment, each
     COPY, each TRIM ...), so U goes back one step at a time, not to before the whole command */
  function commitStep(undoOpt) {
    if (!cmd || !cmd.dirty) return;
    if (undoOpt && cmd.steps > 0) {   // the command's own Undo took back its last step: drop that step's undo entry too
      UndoList.take(undoStack);
      cmd.steps--; docTick++;
      cmd.snapshot = serialize(); cmd.dirty = false; autosave();
      return;
    }
    if (window.Cons && !Cons.afterEdit(doc, cmd.snapshot)) { restore(cmd.snapshot); cmd.dirty = false; return; }
    pushUndo(cmd.snapshot); autosave();
    cmd.snapshot = serialize(); cmd.dirty = false; cmd.steps = (cmd.steps || 0) + 1;
  }
  /* 'ZOOM or 'PAN while another command waits for an answer: that command is held and goes on afterwards */
  const VIEW_CMDS = new Set(['ZOOM', 'PAN']), VIEW_NOW = new Set(['ZE', 'ZI', 'ZO', 'REDRAW', 'REDRAWALL', 'REGEN', 'REGENALL', 'QUICKCALC', 'CALCULATOR', 'SYMBOL', 'SYMBOLS']);
  const canHold = () => !!(cmd && !cmd.held && cmd.req && !['mtext', 'string', 'pan'].includes(cmd.req.type) && cmd.name !== 'GRIP');
  function runInside(name, gen) {
    const held = { cmd, preview: api.preview, highlight: api.highlight, previewHide: api.previewHide, gripIds: api.gripIds, ptMod, oneShot, tracked, lastPoint, sel: [...selection] };
    selection.clear(); win = null; api.preview = null; ptMod = null; oneShot = null; tracked = []; trackHit = null;
    cmd = { name, gen, req: null, snapshot: held.cmd.snapshot, dirty: false, steps: 0, held, plane: undefined };
    log(`>> ${name}`, 'echo'); step(undefined);
  }
  function resume(held) {
    cmd = held.cmd; ({ ptMod, oneShot, tracked, lastPoint } = held);
    Object.assign(api, { preview: held.preview, highlight: held.highlight, previewHide: held.previewHide, gripIds: held.gripIds });
    selection.clear(); held.sel.forEach((id) => selection.add(id));
    log(`Resuming ${cmd.name}.`, 'muted'); updatePrompt(); updateCursor(); refreshSelectionUI(); updateTooltip(); render();
  }
  function finishCommand() {
    if (!cmd) return;
    if (cmd.held) { const h = cmd.held; cmd = null; api.preview = null; resume(h); return; }
    if (cmd.dirty && window.Cons && !Cons.afterEdit(doc, cmd.snapshot)) { restore(cmd.snapshot); cmd.dirty = false; }
    if (cmd.dirty) { pushUndo(cmd.snapshot); autosave(); cmd.steps = (cmd.steps || 0) + 1; }
    /* a command that ended without drawing anything leaves none of the layers it had got ready */
    else if (!cmd.steps && cmd.layers && doc.layers.length > cmd.layers.length) { const old = new Set(cmd.layers), used = new Set([doc.currentLayer]); for (const L of [doc.entities, ...Object.values(doc.blocks).map((b) => b.ents), ...doc.layouts.map((l) => l.ents)]) for (const e of L) used.add(e.layer); doc.layers = doc.layers.filter((l) => old.has(l) || used.has(l.name)); }
    if (cmd.steps && window.CadoraUX && cmd.name !== 'GRIP') CadoraUX.logActivity(cmd.name, 'Executed drawing command');
    cmd = null;
    api.preview = null; api.highlight = []; api.previewHide = null; api.gripIds = null; if (win && win.fence) win = null;
    ptMod = null; oneShot = null; tracked = []; trackHit = null;
    for (const id of [...selection]) if (!byId(id)) selection.delete(id);
    updatePrompt(); refreshAll(); updateTooltip();
  }
  /* one: Esc, which leaves a 'ZOOM or 'PAN and goes on with the command it was called from */
  function cancelCommand(one) {
    if (!cmd) return;
    closeTextEditor(false, true);
    try { cmd.gen.return(); } catch (e) { /* ignore */ }
    log('*Cancel*', 'muted');
    finishCommand();
    if (one !== 'one' && cmd) cancelCommand();
  }

  const IMMEDIATE = {
    UNDO: [undo, 'Reverses the most recent action'], U: [undo, 'Undo'], REDO: [redo, 'Reverses the previous UNDO'],
    NEW: [newDrawing, 'Creates a new drawing'], QNEW: [newDrawing, 'Creates a new drawing'],
    CLOSE: [() => closeTab(activeTab), 'Closes the current drawing (asks to save changes)'],
    TOOLPALETTES: [() => { togglePalette('#palTools'); if (!$('#palTools').hidden) buildToolPalette(); }, 'Shows or hides the Tool Palettes (draw, modify, annotate, blocks)'], TP: [() => { togglePalette('#palTools', true); buildToolPalette(); }, 'Tool Palettes'],
    QUICKCALC: [() => CalcPanel.toggle(), 'Opens or closes the calculator, normal and scientific'], QC: [() => CalcPanel.toggle(), 'Calculator'], CALCULATOR: [() => CalcPanel.toggle(), 'Opens or closes the calculator, normal and scientific'],
    SYMBOL: [() => SymbolPanel.toggle(), 'Symbols for texts: drafting, mathematics, Greek, arrows, units and more'], SYMBOLS: [() => SymbolPanel.toggle(), 'Symbols for texts'],
    TOOLPALETTESCLOSE: [() => togglePalette('#palTools', false), 'Closes the Tool Palettes'],
    OOPS: [oops, 'Restores the objects removed by the last ERASE'],
    REGEN: [() => { styleVersion++; render(); }, 'Regenerates the drawing and redraws the view'], REGENALL: [() => { styleVersion++; render(); }, 'Regenerates the drawing'],
    REDRAW: [() => render(), 'Redraws the view'], REDRAWALL: [() => render(), 'Redraws the view'],
    DXFIN: [() => { const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.dxf'; inp.onchange = () => { const f = inp.files[0]; if (!f) return; if (!/\.dxf$/i.test(f.name)) { log('DXFIN opens .dxf files.', 'err'); return; } $('#fileInput').onchange({ target: { files: [f], value: '' } }); }; inp.click(); }, 'Opens a DXF file in a new drawing'],
    QUICKPROPERTIES: [() => togglePalette('#palProps', true), 'Shows the properties of the selected objects'], QP: [() => togglePalette('#palProps', true), 'Quick properties'], OPEN: [() => (window.WebCADDesktop ? window.WebCADDesktop.open() : $('#fileInput').click()), 'Opens a drawing (.dwg / .dxf / .json)'],
    SAVE: [quickSave, 'Saves the drawing'], QSAVE: [quickSave, 'Saves the drawing'],
    SAVEAS: [saveAsDialog, 'Saves the drawing under a new name and file type (DWG, DXF, Cadora)'],
    SAVEDWG: [() => (blockEdit() ? quickSave() : window.WebCADDesktop ? window.WebCADDesktop.saveDWG() : downloadDWG()), 'Saves the drawing as a DWG file'],
    DWGOUT: [() => IMMEDIATE.SAVEDWG[0](), 'Saves as DWG (desktop app)'],
    DWGSETUP: [() => (window.WebCADDesktop ? window.WebCADDesktop.converter(true) : log('DWG converters are configured in the desktop app.', 'muted')), 'Choose the DWG converter program (desktop app)'],
    DXFOUT: [exportDXF, 'Exports DXF'], EXPORT: [exportDXF, 'Exports DXF'], SVG: [exportSVG, 'Exports SVG'], PNG: [exportPNG, 'Exports a PNG image'],
    DXFOUTR12: [exportDXF12, 'Exports DXF R12 (for very old programs)'],
    EXPORTPDF: [exportPDF, 'Saves a vector PDF using the current plot settings'], PDF: [exportPDF, 'Saves a vector PDF'],
    PLOT: [() => plot(), 'Plot / print the drawing to PDF or a printer'], PRINT: [() => plot(), 'Plot / print the drawing'],
    HELP: [showHelp, 'Lists commands'], '?': [showHelp, 'Lists commands'],
    ABOUT: [showAbout, 'About Cadora, licences and third-party notices'],
    LAYER: [() => togglePalette('#palLayers', true), 'Layer Properties Manager'], LA: [() => togglePalette('#palLayers', true), 'Layer Properties Manager'],
    PROPERTIES: [() => togglePalette('#palProps'), 'Properties palette'], PR: [() => togglePalette('#palProps', true), 'Properties palette'], CH: [() => togglePalette('#palProps', true), 'Properties palette'],
    DSETTINGS: [() => openSettingsTab(0), 'Drafting Settings'], DS: [() => openSettingsTab(0), 'Drafting Settings'],
    OPTIONS: [() => openSettingsTab(3), 'Options & Appearance'], OP: [() => openSettingsTab(3), 'Options & Appearance'],
    UNITS: [() => openSettingsTab(4), 'Units and precision'], UN: [() => openSettingsTab(4), 'Units'],
    GRID: [() => toggle('grid'), 'Toggles grid'], SNAP: [() => toggle('snap'), 'Toggles snap'], ORTHO: [() => toggle('ortho'), 'Toggles ortho'],
    OSNAP: [() => toggle('osnap'), 'Toggles object snap'], POLAR: [() => toggle('polar'), 'Toggles polar tracking'],
    ZE: [() => zoomCmd.extents(), 'Zoom extents'], ZI: [() => zoomAt(W / 2, H / 2, 1.5), 'Zoom in'], ZO: [() => zoomAt(W / 2, H / 2, 1 / 1.5), 'Zoom out'],
    SELECTALL: [selectAll, 'Selects all objects'], AI_SELALL: [selectAll, 'Selects all objects'],
    UCSICON: [() => toggle('ucsIcon'), 'Shows/hides the UCS icon'],
    DYNAMICUCS: [() => { S.dynamicUcs = S.dynamicUcs === false; log(`<Dynamic UCS ${S.dynamicUcs ? 'on' : 'off'}>`, 'muted'); autosave(); }, 'Turns dynamic UCS on or off (face-aligned UCS when available)'],
    DUCS: [() => IMMEDIATE.DYNAMICUCS[0](), 'Turns dynamic UCS on or off'],
    NAVVCUBE: [() => { if (window.View3D && View3D.toggleCube) View3D.toggleCube(); else toggle('viewCube'); }, 'Shows/hides the Orientation Cube'],
    NAVBAR: [() => toggle('navBar'), 'Shows/hides the navigation bar'],
    COMMANDLINE: [() => toggle('cmdLine'), 'Shows/hides the command line (Ctrl+9)'],
    TOOLBAR: [() => { setMenuBar(!S.menuBar); log(`<Menu bar ${S.menuBar ? 'on' : 'off'}>`, 'muted'); }, 'Shows or hides the menu bar'],
    MENUBAR: [() => { setMenuBar(!S.menuBar); log(`<Menu bar ${S.menuBar ? 'on' : 'off'}>`, 'muted'); }, 'Shows or hides the drop-down menu bar above the ribbon'],
    CMDAUTOHIDE: [() => { S.cmdAutoHide = !S.cmdAutoHide; log(`<Auto-minimise command line ${S.cmdAutoHide ? 'on' : 'off'}>`, 'muted'); autosave(); syncCmdMini(); }, 'Turns auto-minimising of the idle command line on or off'],
    CLEANSCREEN: [() => $('#app').classList.toggle('clean'), 'Clean screen'],
    IMAGEATTACH: [() => imageAttach(), 'Attach a raster image (PNG, JPG…)'], IAT: [() => imageAttach(), 'Attach an image'],
    OLE: [() => { log('OLE object embedding is not supported. Use IMAGEATTACH to place an image. Existing DWG/DXF OLE pictures are displayed when readable.', 'muted'); imageAttach(); }, 'Insert an OLE object (image attach fallback)'],
    INSERTOBJ: [() => IMMEDIATE.OLE[0](), 'Insert an OLE object (image attach fallback)'],
    XATTACH: [() => xAttach(), 'Attach another drawing (DXF/JSON) as a reference'], XA: [() => xAttach(), 'Attach a drawing'],
    INSERTFILE: [() => insertBlockFromFile(), 'Insert a block from a DWG/DXF/JSON file'],
    STYLE: [() => openTextStyleDlg(), 'Text Style manager'], ST: [() => openTextStyleDlg(), 'Text Style manager'],
    DIMSTYLE: [() => openDimStyleDlg(true), 'Dimension Style manager'], D: [() => openDimStyleDlg(true), 'Dimension Style manager'],
    QSELECT: [() => openQSelect(), 'Quick Select by type and property'],
    PUBLISH: [() => publish(), 'Plot all layouts to one multi-sheet PDF'],
    SHEETSET: [() => openSheetSet(), 'Sheet Set Manager: number, title, order, title blocks and publishing of all sheets (layouts)'],
    MSPACE: [() => { if (space.mode === 'paper') { const v = curLayout().ents.find((e) => e.type === 'vport'); if (v) setSpace({ mode: 'mspace', li: space.li, vid: v.id }); } }, 'Work in model space through a viewport'],
    MS: [() => IMMEDIATE.MSPACE[0](), 'Model space in viewport'],
    PSPACE: [() => { if (space.mode === 'mspace') setSpace({ mode: 'paper', li: space.li }); }, 'Return to paper space'], PS: [() => IMMEDIATE.PSPACE[0](), 'Paper space'],
    PAGESETUP: [() => { lastCmd = 'PAGESETUP'; const i = recentCmds.indexOf('PAGESETUP'); if (i >= 0) recentCmds.splice(i, 1); recentCmds.unshift('PAGESETUP'); if (recentCmds.length > 8) recentCmds.pop(); runGen('PAGESETUP', PAGESETUP()); }, 'Paper size and orientation of the layout'],
    LAYOUT: [() => newLayoutCmd(), 'Create a new layout'],
    /* Commands with real generators live in Commands.defs. They are intentionally not repeated
       here: an IMMEDIATE entry would shadow the generator (and its options/presets) entirely. */
    OTRACK: [() => toggle('otrack'), 'Toggles object snap tracking'],
    LAYERPALETTE: [() => togglePalette('#palLayers', true), 'Opens the Layer Properties Manager'],
    CLASSICLAYER: [() => togglePalette('#palLayers', true), 'Opens the Layer Properties Manager'],
    LAYERCLOSE: [() => togglePalette('#palLayers', false), 'Closes the Layer Properties Manager'],
    CLASSICINSERT: [() => insertBlockFromFile(), 'Inserts a block from a drawing file'],
    COMMANDLINEHIDE: [() => { if (S.cmdLine !== false) toggle('cmdLine'); }, 'Hides the command line window'],
    TEXTSCR: [() => showHistory(true), 'Opens the expanded command history window'],
    GRAPHSCR: [() => showHistory(false), 'Switches from the text window to the drawing area'],
    HIDEPALETTES: [() => { ['#palProps', '#palLayers', '#palHatch'].forEach((s) => togglePalette(s, false)); }, 'Hides all currently displayed palettes'],
    MODEL: [() => { if (space.mode !== 'model') setSpace({ mode: 'model' }); }, 'Switches from a layout tab to the Model tab'],
    RIBBON: [() => { const rb = $('#ribbon'); if (rb) rb.hidden = false; setRibbonState(''); }, 'Shows the ribbon'],
    RIBBONCLOSE: [() => { const rb = $('#ribbon'); if (rb) rb.hidden = true; }, 'Hides the ribbon'],
    JPGOUT: [() => exportJPG(), 'Saves the current view as a JPEG image'],
    COPYHIST: [() => { const txt = [...$$('#cmdHistory div')].map((d) => d.textContent).join('\n'); if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt); log('Command history copied to clipboard.'); }, 'Copies the command history text to the clipboard'],
  };
  /* a command that only changes the view, called while another one is running: true when it was run inside it */
  function viewCommand(text) {
    const [n, preset] = text.trim().toUpperCase().split(':'), full = Commands.aliases[n] || n;
    if (cmd && VIEW_NOW.has(n) && IMMEDIATE[n]) { IMMEDIATE[n][0](); return true; }
    if (!canHold() || !VIEW_CMDS.has(full)) return false;
    runInside(full, Commands.defs[full][0](api, preset)); return true;
  }
  function startCommand(text, now) {
    if (now !== true && later(() => startCommand(text))) return;
    if (cmd && viewCommand(text)) return;
    if (typeof text === 'string' && text.toUpperCase().startsWith('VIEW:')) {
      const v = text.split(':')[1].toUpperCase();
      const map = { TOP:'Top', BOTTOM:'Bottom', FRONT:'Front', BACK:'Back', LEFT:'Left', RIGHT:'Right' };
      if (map[v] && window.View3D && View3D.setView) { View3D.setView(map[v], { fit: false }); log('View: '+v); return; }
    }
    const raw = text.trim().toUpperCase();
    if (!raw) return;
    const k = raw.indexOf(':');
    const name = k < 0 ? raw : raw.slice(0, k), preset = k < 0 ? undefined : raw.slice(k + 1);
    if (IMMEDIATE[name]) {
      if (cmd) cancelCommand();
      log(`Command: ${name}`, 'echo');
      IMMEDIATE[name][0]();
      if (!['U', 'UNDO', 'REDO'].includes(name)) lastCmd = raw;
      return;
    }
    const full = Commands.aliases[name] || name;
    /* an alias may target an immediate command (e.g. DDIM -> DIMSTYLE), which lives outside
       Commands.defs; resolve it here instead of reporting the alias as unknown. */
    if (IMMEDIATE[full]) {
      if (cmd) cancelCommand();
      log(`Command: ${full}`, 'echo');
      IMMEDIATE[full][0]();
      if (!['U', 'UNDO', 'REDO'].includes(full)) lastCmd = raw;
      return;
    }
    const def = Commands.defs[full];
    if (!def) { log(`Command "${name}" is not available yet.`, 'err'); return; }
    lastCmd = preset ? `${full}:${preset}` : full;
    const i = recentCmds.indexOf(full); if (i >= 0) recentCmds.splice(i, 1);
    recentCmds.unshift(full); if (recentCmds.length > 8) recentCmds.pop();
    runGen(full, def[0](api, preset));
  }
  function showHelp() {
    log('— Commands (aliases) —', 'echo');
    const rev = {};
    for (const [a, n] of Object.entries(Commands.aliases)) (rev[n] = rev[n] || []).push(a);
    for (const [n, [, d]] of Object.entries(Commands.defs)) log(`${n.padEnd(11)} ${(rev[n] || []).join(', ').padEnd(13)} ${d}`, 'mono');
    log('UNDO (U), REDO, NEW, OPEN, SAVE, SAVEAS, DXFOUT, SVG, PNG, PLOT, LAYER (LA), PROPERTIES, DSETTINGS (DS), ZE, ZI, ZO, PURGE', 'mono');
    log('Coordinates: x,y absolute | @dx,dy relative | @dist<angle polar | a number = distance toward cursor', 'mono');
    log('F2 history · F3 OSNAP · F7 GRID · F8 ORTHO · F9 SNAP · F10 POLAR · F12 DYN · Ctrl+1 Properties · Ctrl+9 Cmd line · Ctrl+0 Clean screen', 'mono');
    log('Run USERGUIDE (or Help -> User Guide) to open the complete packaged User Guide.', 'muted');
    listed('The list of commands');
  }
  function openUserGuide() {
    const dlg = $('#dlgGuide'), frame = $('#guideFrame');
    if (!dlg) return;
    if (frame && (!frame.getAttribute('src') || frame.getAttribute('src') === 'about:blank')) {
      frame.setAttribute('src', 'user-guide.html');
    }
    togglePalette('#dlgGuide', true);
  }

  function showAbout() {
    const dlg = document.getElementById('aboutDlg');
    if (!dlg || !dlg.hidden) return;
    const sub = document.getElementById('aboutSub');
    if (sub && window.__TAURI__ && window.__TAURI__.app && window.__TAURI__.app.getVersion) {
      window.__TAURI__.app.getVersion().then((v) => { if (v) sub.textContent = `Version ${v} · Commercial Edition`; }).catch(() => {});
    }
    dlg.hidden = false;
    if (window.WebCADLicence) {
      const licEl = document.getElementById('aboutLicence');
      if (licEl) {
        window.WebCADLicence.status().then((s) => {
          if (s.mode === 'licensed') licEl.textContent = `Licensed to ${s.name || '—'} · ${s.serial} · ${s.plan === 'lifetime' ? 'Lifetime licence' : 'Licence expires ' + (s.exp || '—')}`;
          else if (s.mode === 'trial') licEl.textContent = `Trial: ${s.daysLeft} day(s) remaining (expires ${s.expiresOn}). Activate with a licence key to keep using Cadora.`;
          else if (s.mode === 'expired') licEl.textContent = `Trial expired on ${s.expiresOn}. Activate with a licence key to keep using Cadora.`;
          else licEl.textContent = `Licence key problem: ${s.reasonText || s.reason}. Re-activate below.`;
        }).catch(() => {});
      }
      const act = document.getElementById('aboutActivate');
      if (act) act.onclick = () => { dlg.hidden = true; window.WebCADLicence.showGate().then(() => { const c = document.getElementById('cmd'); if (c) c.focus(); }); };
      const rem = document.getElementById('aboutRemoveKey');
      // Removing a key does NOT restart the trial (the trial clock is tamper-evident and
      // mirrored across slots). The gate re-opens immediately if the trial has expired.
      if (rem) rem.onclick = async () => {
        window.WebCADLicence.removeStoredKey();
        log('Licence key removed. The 14-day trial clock is unchanged.', 'muted');
        const s = await window.WebCADLicence.status();
        if (s.mode === 'expired') { dlg.hidden = true; window.WebCADLicence.showGate(); }
      };
    }

    const close = () => {
      dlg.hidden = true;
      dlg.onmousedown = null;
      document.removeEventListener('keydown', onKey, true);
      const c = document.getElementById('cmd');
      if (c) c.focus();
    };
    const onKey = (ev) => {
      if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); close(); }
    };
    dlg.querySelectorAll('[data-about-close]').forEach((b) => { b.onclick = close; });
    dlg.onmousedown = (ev) => { if (ev.target === dlg) close(); };
    document.addEventListener('keydown', onKey, true);
    const ok = dlg.querySelector('.about-foot [data-about-close]');
    if (ok) setTimeout(() => ok.focus(), 0);
  }

  function matchOption(options, text) {
    if (!options || !options.length) return null;
    const T = text.toUpperCase();
    const exact = options.find((o) => o.toUpperCase() === T);
    if (exact) return exact;
    // the capital letters of an option are its short key: eXit -> X, COUnt -> COU, ROTate items -> ROT
    const key = (o) => (o.match(/[A-Z]+/g) || []).join('');
    if (/^[A-Z]+$/.test(T)) { const k = options.find((o) => /[a-z]/.test(o) && key(o) === T); if (k) return k; }
    if (/^[A-Z]/.test(T)) return options.find((o) => o.toUpperCase().startsWith(T)) || null;
    if (T.length === 1) return options.find((o) => /^\d/.test(o) && o[0] === T) || null;
    return null;
  }
  /* user coordinate system: origin and rotation in the XY plane (doc.ucs), identity when absent */
  const ucs = () => doc.ucs || null;
  const ucsAng = () => (doc.ucs ? doc.ucs.ang || 0 : 0);
  const ucsVec = (v) => { const a = ucsAng(); return a ? G.rot(v, a) : v; };            // UCS direction → world
  const ucsToW = (p) => { const u = ucs(); if (!u) return p; const v = ucsVec(P(p.x, p.y)); return Object.assign(P(u.ox + v.x, u.oy + v.y), p.z != null ? { z: p.z } : {}); };
  const wToUcs = (p) => { const u = ucs(); if (!u) return p; return G.rot(P(p.x - u.ox, p.y - u.oy), -ucsAng()); };
  function parsePoint(text, req) {
    const base = req.base || lastPoint, t = text.trim();
    if (t === '@') { const b = req.from || base; return b ? { ...b } : null; }      // the last point itself
    if (ucs() && /^@?\*/.test(t)) {   // *x,y (or @*dx,dy) is in world coordinates whatever the UCS
      const sv = doc.ucs; doc.ucs = null;
      try { return parsePoint(t.replace('*', ''), req); } finally { doc.ucs = sv; }
    }
    const q = Units.point(t);
    if (q) {
      if (q.rel && !base) return null;
      const u = !!ucs(), o = q.rel ? base : P(0, 0), Z = (p, z) => (z != null && z !== 0 ? Object.assign(p, { z }) : p);
      if (q.xyz) {
        const [x, y, z] = q.xyz; if (!q.rel) { const p = z == null ? P(x, y) : Object.assign(P(x, y), { z }); return u ? ucsToW(p) : p; }
        const v = ucsVec(P(x, y)), p = P(base.x + v.x, base.y + v.y); return u || z != null ? Object.assign(p, { z: (base.z || 0) + (z || 0) }) : Z(p, base.z);
      }
      const a = G.rad(q.a), h = q.b == null ? 0 : q.d * Math.sin(G.rad(q.b)), flat = q.b == null ? q.d : q.d * Math.cos(G.rad(q.b)), dz = q.b == null ? q.z || 0 : h;      // d<a  d<a,z  d<a<b (b: up from the plane)
      return q.rel ? Z(G.polar(base, a + ucsAng(), flat), (base.z || 0) + dz) : u ? ucsToW(Z(G.polar(o, a, flat), dz)) : Z(G.polar(o, a, flat), dz);
    }
    const d = req.base ? Units.parse(t) : null;
    if (d != null) {
      let dir = (function(){ const d = { x: (cursor.x - req.base.x), y: (cursor.y - req.base.y), z: cmd && FLAT_CMDS.has(cmd.name) ? 0 : ((cursor.z || 0) - (req.base.z || 0)) }; const l = Math.hypot(d.x, d.y, d.z); return l > 1e-9 ? { x: d.x / l, y: d.y / l, z: d.z / l } : { x: 1, y: 0, z: 0 }; })();
      if (req.zDir && Array.isArray(req.zDir)) dir = { x: req.zDir[0], y: req.zDir[1], z: req.zDir[2] };
      // marked (not enumerable, so never copied into a drawing) so a command can tell a typed distance from a click
      return Object.defineProperty({ x: req.base.x + dir.x * d, y: req.base.y + dir.y * d, z: (req.base.z || 0) + (dir.z || 0) * d }, 'typed', { value: true });
    }
    return null;
  }
  /* @dx,dy (and @dist<angle) while a solid is being drawn on a face: along the axes of that face */
  function relOnPlane(text, req, pl) {
    const b = req.base || lastPoint; if (!b) return null;
    const keep = doc.ucs, n = Ent.planeNormal3(pl); let q; doc.ucs = null;
    try { q = parsePoint(text, { base: P(0, 0) }); } finally { doc.ucs = keep; }
    if (!q) return null;
    const N = Array.isArray(n) ? n : [n.x, n.y, n.z], k = q.z || 0, d = (a) => q.x * (pl.x[a] || 0) + q.y * (pl.y[a] || 0);
    return { x: b.x + d('x') + N[0] * k, y: b.y + d('y') + N[1] * k, z: (b.z || 0) + d('z') + N[2] * k };
  }
  const isKnownCommand = (t) => { const n = t.toUpperCase().split(':')[0]; return !!(IMMEDIATE[n] || Commands.aliases[n] || Commands.defs[n]); };

  const rec = (t) => { const A = window.WebCADAuto; if (A && A.recording) A.recorded.push(String(t)); };
  const f6 = (v) => String(+(+v).toFixed(6));
  /* UNION, SUBTRACT and SLICE give their result a moment after the command has ended. What is typed or chosen meanwhile waits and goes on with
   * the result; without this the result, when it came, ended the command that had just been started */
  let jobs = 0; const ahead = [];
  function later(fn) { if (!jobs || (cmd && !ahead.length)) return false; if (!ahead.length) log('Waiting for the 3D result…', 'muted'); ahead.push(fn); return true; }
  const jobStart = () => { jobs++; };
  function jobEnd() { jobs = Math.max(0, jobs - 1); while (!jobs && ahead.length) { const f = ahead.shift(); try { f(); } catch (e) { ahead.length = 0; throw e; } } }
  function submit(text) {
    if (later(() => submit(text))) { $('#cmd').value = ''; hideAC(); return; }
    rec(text.trim());
    text = text.trim();
    $('#cmd').value = '';
    hideAC();
    const lispSrc = !window.Lisp || (cmd && cmd.req && ['string', 'mtext'].includes(cmd.req.type)) ? null : /^\(/.test(text) ? text : /^![A-Za-z*_]/.test(text) ? text.slice(1) : null;
    if (lispSrc != null) {   // LISP at the command line (!var shows a variable); inside a command its value is the answer
      if (!cmd) { window.Lisp.evalLine(lispSrc); return; }
      if (cmd.name !== 'LISPEVAL') {
        let v;
        try { v = window.Lisp.evalSync(lispSrc); } catch (e) { log('; error: ' + e.message, 'err'); return; }
        const inp = window.Lisp.toInput(cmd.req, v);
        log(`${promptText()}: ${text} = ${window.Lisp.show(v, true)}`, 'muted');
        if (inp === undefined) { log('That value does not answer this prompt.', 'err'); return; }
        step(inp); return;
      }
    }
    if (/^'\s*[A-Za-z]/.test(text) && !(cmd && cmd.req && ['mtext', 'string'].includes(cmd.req.type))) {      // 'Z, 'PAN: also inside another command
      const n = text.slice(1).trim();
      if (!cmd) { startCommand(n); return; }
      if (!viewCommand(n)) log(`"${n}" cannot be used while ${cmd.name} is running.`, 'err');
      return;
    }
    if (!cmd) {
      if (!text) { if (lastCmd) startCommand(lastCmd); return; }
      startCommand(text);
      return;
    }
    const r = cmd.req;
    if (text) log(`${promptText()}: ${text}`, 'muted');
    if (r.type === 'mtext') { closeTextEditor(false, true); step(text ? text.replace(/\\P/g, '\n') : null); return; }
    if (r.type === 'string') { step(text || null); return; }
    if (!text) {
      if (r.type === 'select') { const ids = [...selection]; selection.clear(); step(ids); return; }
      step(r.default !== undefined ? r.default : null);
      return;
    }
    const UP = text.toUpperCase();
    const FILT_WORDS = ['.X', '.Y', '.Z', '.XY', '.XZ', '.YZ'];
    const special = r.type === 'point' && (SNAP_WORDS[UP] || FILT_WORDS.includes(UP) || ['FROM', 'FRO', 'M2P', 'MTP', 'TT', 'NONE', 'NON'].includes(UP));
    const o = special ? null : matchOption(r.options, text);
    if (o) { step({ option: o }); return; }
    if (UP === 'TT' && ['distance', 'angle'].includes(r.type)) { ptMod = { type: 'tt' }; log('Specify temporary OTRACK point:', 'muted'); return; }
    const sf = r.acceptScale && text.match(/^(\d+\.?\d*|\.\d+)\s*(xp?)$/i);      // ZOOM: 2x, 0.5xp
    if (sf) { step({ scale: +sf[1], unit: sf[2].toLowerCase() }); return; }
    switch (r.type) {
      case 'point': {
        const U = text.toUpperCase();
        if (U === 'NONE' || U === 'NON') { oneShot = 'none'; log('(snap override: NONE)', 'muted'); updateCursor(); render(); return; }
        if (SNAP_WORDS[U]) { oneShot = SNAP_WORDS[U]; log(`(snap override: ${U})`, 'muted'); updateCursor(); render(); return; }
        if (FILT_WORDS.includes(U)) { const ax = U.slice(1); ptMod = { type: 'filter', axes: ax, got: null }; log(`of (.${ax}):`, 'muted'); return; }
        if (U === 'FROM' || U === 'FRO') { ptMod = { type: 'from' }; log('Base point:', 'muted'); return; }
        if (U === 'M2P' || U === 'MTP') { ptMod = { type: 'm2p', pts: [] }; log('First point of mid:', 'muted'); return; }
        if (U === 'TT') { ptMod = { type: 'tt' }; log('Specify temporary OTRACK point:', 'muted'); return; }
        const rq = ptMod && ptMod.type === 'from' && ptMod.base ? { ...r, base: ptMod.base } : r;
        const p = cmd.facePlane && text.startsWith('@') ? relOnPlane(text, rq, cmd.facePlane) : parsePoint(text, rq);
        if (p) { feedPoint(p, true); }
        else if (r.acceptNumber && isNum(text)) step(Units.parse(text));
        else log('Point or option keyword required.', 'err');
        break;
      }
      case 'distance': case 'number': case 'angle':
        const typed = r.type === 'angle' ? Units.angle(text) : Units.parse(text);
        if (typed != null) {
          // PRESSPULL: a plain number goes the way the pointer shows (r.h is the height last shown for this prompt)
          const back = r.followPointer && r.h < 0 && typed > 0, v = back ? -typed : typed;
          if (back) { const A = window.WebCADAuto; if (A && A.recording && A.recorded.length) A.recorded[A.recorded.length - 1] = String(v); }
          step(v);
        }
        else log((r.type === 'angle' ? 'Requires an angle, for example 45 or 45d30\'' : 'Requires a numeric value') + (r.options ? ' or option keyword.' : '.'), 'err');
        break;
      case 'select': {
        /* L: the object made last; P: the objects the previous command was given */
        const word = { L: 'last', LAST: 'last', P: 'previous', PREVIOUS: 'previous' }[text.toUpperCase()];
        if (word) {
          const l = word === 'last' ? ents().filter((e) => isEditable(e) && !(e.live && window.Live3D && Live3D.mine() === e)).reduce((m, e) => (!m[0] || e.id > m[0].id ? [e] : m), []).map((e) => e.id) : prevIds.filter((id) => { const e = byId(id); return e && isEditable(e); }), n = selection.size;
          l.forEach((id) => groupMembers(id).forEach((g) => selection.add(g))); log(l.length ? `${selection.size - n} found, ${selection.size} total` : word === 'last' ? 'There is no object yet.' : 'There is no previous selection.', l.length ? undefined : 'err'); if (!selectDone()) { refreshSelectionUI(); render(); }
          break;
        }
        const m = text.match(/^([WC])\s+(\S+)\s+(\S+)$/i);
        if (m) {
          const a1 = parsePoint(m[2], {}), a2 = parsePoint(m[3], {});
          if (a1 && a2) {
            const rect = { x1: Math.min(a1.x, a2.x), y1: Math.min(a1.y, a2.y), x2: Math.max(a1.x, a2.x), y2: Math.max(a1.y, a2.y) };
            let n = 0;
            for (const e of ents()) if (isEditable(e) && (m[1].toUpperCase() === 'C' ? Ent.crossesRect(e, rect) : Ent.insideRect(e, rect))) { selection.add(e.id); n++; }
            log(`${n} found, ${selection.size} total`); render();
            break;
          }
        }
        const sp = parsePoint(text, {});
        if (sp) { const id = pickAt(sp, true); if (id) { groupMembers(id).forEach((g) => selection.add(g)); log(`1 found, ${selection.size} total`); render(); } else log('No object at that point.', 'muted'); break; }
      }
      // falls through for ALL / errors
      // eslint-disable-next-line no-fallthrough
      case 'select-all':
        if (text.toUpperCase() === 'ALL') { ents().filter(isEditable).forEach((e) => selection.add(e.id)); log(`${selection.size} found. Press Enter to continue.`); render(); }
        else log('Select objects, type L (last), P (previous) or ALL, or press Enter.', 'err');
        break;
      case 'keyword': log('Invalid option keyword.', 'err'); break;
      case 'entity': {
        const ep = parsePoint(text, {});
        const id = ep ? pickAt(ep, false) : null;
        if (id) step({ id, pt: ep }); else log(ep ? 'No object at that point.' : 'Pick an object on screen (or type its x,y).', 'err');
        break;
      }
      default: break;
    }
  }

  /* ================================ View ================================ */
  function resize() {
    const r = canvas.parentElement.getBoundingClientRect();
    DPR = window.devicePixelRatio || 1;
    W = Math.max(1, r.width); H = Math.max(1, r.height);
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    render();
  }
  const viewObj = () => (space.mode === 'model' ? view : curLayout().view);
  function zoomAt(sx, sy, f) {
    if (window.View3D && View3D.active && View3D.active()) { api.zoomFactor(f); return; }
    syncMap();
    const before = s2w(sx, sy);
    const vp = curVport();
    const tgt = vp || viewObj();
    if (vp) { if (vp.locked) { log('The viewport display is locked.', 'muted'); return; } vp.k = Math.min(1e6, Math.max(1e-9, vp.k * f)); }
    else tgt.scale = Math.min(1e6, Math.max(1e-6, tgt.scale * f));
    syncMap();
    const after = s2w(sx, sy);
    tgt.cx += before.x - after.x; tgt.cy += before.y - after.y;
    if (!vp) viewMoving();
    syncMap(); render();
  }
  /* two fingers: what lay under them stays under them (screen places before and after, and by how much they spread) */
  function pinch(f, x0, y0, x1, y1) {
    const r = canvas.getBoundingClientRect(); syncMap(); const a = s2w(x0 - r.left, y0 - r.top), vp = curVport(), tgt = vp || viewObj();
    if (vp && vp.locked) return; if (vp) vp.k = Math.min(1e6, Math.max(1e-9, vp.k * f)); else tgt.scale = Math.min(1e6, Math.max(1e-6, tgt.scale * f));
    syncMap(); const b = s2w(x1 - r.left, y1 - r.top); tgt.cx += a.x - b.x; tgt.cy += a.y - b.y; mouse.inside = false; if (!vp) viewMoving(); syncMap(); render();
  }
  /* fill: how much of the view the window takes (1 = all of it, as ZOOM Window does) */
  function zoomWindow(a, b, fill) {
    if (window.View3D && View3D.active && View3D.active()) { api.zoomWindow(a, b); return; }
    const w = Math.abs(b.x - a.x), h = Math.abs(b.y - a.y);
    if (w < 1e-12 && h < 1e-12) return;
    const vp = curVport();
    if (vp) {
      if (vp.locked) { log('The viewport display is locked.', 'muted'); return; }
      vp.cx = (a.x + b.x) / 2; vp.cy = (a.y + b.y) / 2;
      vp.k = Math.min((vp.x2 - vp.x1) / Math.max(w, 1e-12), (vp.y2 - vp.y1) / Math.max(h, 1e-12)) * (fill || 0.95);
    } else {
      const v = viewObj();
      v.cx = (a.x + b.x) / 2; v.cy = (a.y + b.y) / 2;
      v.scale = Math.min(W / Math.max(w, 1e-12), H / Math.max(h, 1e-12)) * (fill || 0.85);
    }
    syncMap(); render();
  }
  function extents(list) {
    const es = (list || ents()).filter(isVisible);
    if (!es.length) return null;
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    for (const e of es) { const b = bb(e); x1 = Math.min(x1, b.x1); y1 = Math.min(y1, b.y1); x2 = Math.max(x2, b.x2); y2 = Math.max(y2, b.y2); }
    return { x1, y1, x2, y2 };
  }
  function zoomExtents() {
    if (window.View3D && View3D.active && View3D.active()) { View3D.zoomExtents(); return; }
    if (space.mode === 'paper') {
      const L = curLayout(), [pw, ph] = paperSize(L);
      L.view = { cx: pw / 2, cy: ph / 2, scale: Math.min(W / (pw * 1.12), H / (ph * 1.12)) };
      syncMap(); render(); return;
    }
    const px = proxyEnts();   // objects kept from the file (pictures, wipeouts ...) count for the extents too
    const e = extents(px.length ? [...px, ...doc.entities] : doc.entities);
    if (!e) { if (space.mode === 'model') { const u = emptySpan(); view.cx = 150 * u; view.cy = 100 * u; view.scale = Math.min(W / 330, H / 230) / u; } syncMap(); render(); return; }
    if (e.x2 - e.x1 < 1e-9 && e.y2 - e.y1 < 1e-9) { e.x1 -= 10; e.x2 += 10; e.y1 -= 10; e.y2 += 10; }
    zoomWindow(P(e.x1, e.y1), P(e.x2, e.y2));
  }

  /* ---------------- ZOOM: what its options do, in the 2D and the 3D view, in layouts and in layout viewports ---------------- */
  const in3D = () => !!(window.View3D && View3D.active && View3D.active());
  /* the view now, with what it belongs to (the model, a sheet or a viewport): Zoom Previous goes back only within the same one */
  function viewNow() {
    if (in3D()) return { key: 'model' + (View3D.split ? '#' + View3D.split.active : ''), three: View3D.zoomer.state() };
    const vp = curVport(), L = curLayout();
    if (vp) return { key: `vp${L.name}|${vp.id}`, vp: { cx: vp.cx, cy: vp.cy, k: vp.k } };
    const v = viewObj(); return v ? { key: space.mode === 'model' ? 'model' : `sheet${L.name}`, two: { cx: v.cx, cy: v.cy, scale: v.scale } } : null;
  }
  const viewSig = (v) => JSON.stringify(v, (k, x) => (k === 'style' ? undefined : typeof x === 'number' ? +x.toPrecision(9) : x));
  const viewHists = new WeakMap();
  const viewHist = (key) => { const t = tabs[activeTab]; if (!t) return { back: [] }; let m = viewHists.get(t); if (!m) viewHists.set(t, m = {}); return (m[key] = m[key] || { back: [], cur: null, next: null, timer: null }); };
  /* called after every redraw: a view that has stood still for a moment is one step, however many wheel clicks led to it */
  function noteView() {
    const v = viewNow(); if (!v) return; const h = viewHist(v.key), sig = viewSig(v);
    if (!h.cur) { h.cur = { v, sig }; return; }
    if (sig === (h.next || h.cur).sig) return;
    h.next = { v, sig }; clearTimeout(h.timer); const due = performance.now() + 600; h.timer = setTimeout(() => { if (performance.now() - due > 150) h.timer = setTimeout(() => keepView(h), 300); else keepView(h); }, 600);      // late: the page was held up, and wheel clicks may still be waiting
  }
  function keepView(h) {
    clearTimeout(h.timer); if (!h.next) return;
    if (h.next.sig !== h.cur.sig) { h.back.push(h.cur); if (h.back.length > 10) h.back.shift(); pushView(h.cur.v, h.next.v); h.cur = h.next; }
    h.next = null;
  }
  /* A view change as a step of Undo. Zooms and pans one after the other are one step; every turn (Top, Front, orbit, 2D to 3D) is one of its own. */
  let viewsFrom = 0;      // while a drawing is being opened or shown its view settles by itself: that is no step
  const facing = (v) => (v.three ? JSON.stringify([...v.three.dir, ...v.three.up, v.three.persp ? 1 : 0].map((x) => +x.toFixed(6))) : '2D');
  function pushView(from, to) {
    if (performance.now() < viewsFrom) return;
    const top = undoStack[undoStack.length - 1], f = facing(to);
    if (top && top.view && top.view.key === to.key && facing(top.view) === f && facing(from) === f) return;
    undoStack.push({ view: from, length: 0 });
    if (undoStack.length > UNDO_MAX_ENTRIES) { const i = undoStack.findIndex((s) => s.view); undoStack.splice(i, 1); }      // rather an old view than a change of the drawing
  }
  /* views that belong to another sheet or viewport, or that are shown already, are passed over */
  function dropStale(list) {
    const now = viewNow(), sig = now && viewSig(now);
    for (let t = list[list.length - 1]; t && t.view && (!now || t.view.key !== now.key || viewSig(t.view) === sig); t = list[list.length - 1]) list.pop();
  }
  /* goes to a view; false when the viewport is locked */
  function showView(v) {
    if (v.three) View3D.zoomer.apply(v.three);
    else if (v.vp) { const vp = curVport(); if (vp.locked) { log('The viewport display is locked.', 'muted'); return false; } Object.assign(vp, v.vp); } else { if (in3D()) View3D.zoomer.leave(); Object.assign(viewObj(), v.two); }
    syncMap(); render(); const now = viewNow(), h = viewHist(now.key), sig = viewSig(now); clearTimeout(h.timer); h.cur = { v: now, sig }; h.next = null;
    if (h.back.length && h.back[h.back.length - 1].sig === sig) h.back.pop();
    return true;
  }
  /* before a zoom command: the view it starts from is a step of its own */
  function markView() { const v = viewNow(); if (!v) return; const h = viewHist(v.key); noteView(); keepView(h); }
  function zoomPrevious() {
    markView(); const v0 = viewNow(); if (!v0) return; const h = viewHist(v0.key), e = h.back.pop();
    if (!e) { log('No previous view saved.'); return; }
    if (showView(e.v)) pushView(v0, e.v); else h.back.push(e);
  }
  const viewSize = () => { const vp = curVport(); return vp ? [vp.x2 - vp.x1, vp.y2 - vp.y1] : [W, H]; };
  const scaleNow = () => { const vp = curVport(); return vp ? vp.k : viewObj().scale; };
  function setView2(cx, cy, k) {
    const vp = curVport(); if (vp && vp.locked) { log('The viewport display is locked.', 'muted'); return; }
    if (vp) { vp.cx = cx; vp.cy = cy; vp.k = Math.min(1e6, Math.max(1e-9, k)); } else Object.assign(viewObj(), { cx, cy, scale: Math.min(1e6, Math.max(1e-6, k)) });
    syncMap(); render();
  }
  /* what All shows: everything drawn together with the limits of the drawing (LIMITS), or the sheet in a layout */
  /* everything is on the screen, and yet it looks empty: a few objects lie so far from the others that all of them are only dots. Say so, and where */
  function farApart() {
    if (space.mode !== 'model') return; const l = []; for (const e of doc.entities) { if (!isVisible(e)) continue; const b = bb(e); if (b && Number.isFinite(b.x1 + b.x2 + b.y1 + b.y2)) l.push(b); } if (l.length < 2) return;
    for (const [a, z] of [['x1', 'x2'], ['y1', 'y2']]) {
      l.sort((p, q) => p[a] - q[a]); let end = l[0][z], gap = 0, at = 0; const last = l.reduce((m, b) => Math.max(m, b[z]), -Infinity), all = last - l[0][a]; for (let i = 1; i < l.length; i++) { if (l[i][a] - end > gap) { gap = l[i][a] - end; at = i; } end = Math.max(end, l[i][z]); }
      if (!(gap > 0.95 * all)) continue; const g = [l.slice(0, at), l.slice(at)].sort((p, q) => q.length - p.length), few = g[1], b = few.reduce((m, c) => ({ x1: Math.min(m.x1, c.x1), y1: Math.min(m.y1, c.y1) }));
      log(`The objects lie in groups that are ${fmt(gap)} apart, so they look like dots. ${few.length} object(s) lie near ${fmt(b.x1)},${fmt(b.y1)}, the other ${g[0].length} elsewhere. ZOOM Object shows the ones you choose; MOVE or ERASE brings the groups together.`, 'hint'); return;
    }
  }
  function wholeArea() {
    if (space.mode === 'paper') { const [pw, ph] = paperSize(curLayout()); return { x1: 0, y1: 0, x2: pw, y2: ph }; }
    const px = proxyEnts(), e = extents([...px, ...doc.entities]), l = doc.limits; if (!e) return l || { x1: 0, y1: 0, x2: 420, y2: 297 };
    return l ? { x1: Math.min(e.x1, l.x1), y1: Math.min(e.y1, l.y1), x2: Math.max(e.x2, l.x2), y2: Math.max(e.y2, l.y2) } : e;
  }
  const zoomCmd = {
    mark: markView, previous: zoomPrevious, in3D,
    /* fn shows what has just been drawn: this view belongs to that change, one Undo takes both back */
    along(fn) { markView(); const n = undoStack.length; fn(); markView(); if (n && !undoStack[n - 1].view) for (const s of undoStack.slice(n)) if (s.view) s.joined = true; },
    extents() { markView(); zoomExtents(); farApart(); },
    all() { markView(); farApart(); if (in3D() || space.mode === 'paper') { zoomExtents(); return; } const a = wholeArea(); if (a.x2 - a.x1 < 1e-9 && a.y2 - a.y1 < 1e-9) zoomExtents(); else zoomWindow(P(a.x1, a.y1), P(a.x2, a.y2)); },
    window(a, b) { markView(); if (in3D()) { if (!View3D.zoomer.window(a, b)) log('The window is too small.'); } else zoomWindow(a, b, 1); },
    objects(ids) {
      markView(); if (in3D()) { View3D.zoomer.objects(ids); return; }
      const e = extents(ids.map(byId).filter(Boolean)); if (!e) return;
      if (e.x2 - e.x1 < 1e-9 && e.y2 - e.y1 < 1e-9) setView2(e.x1, e.y1, scaleNow()); else zoomWindow(P(e.x1, e.y1), P(e.x2, e.y2));
    },
    middle: () => { if (in3D()) return View3D.zoomer.middle(); const v = curVport() || viewObj(); return P(v.cx, v.cy); },
    height: () => (in3D() ? View3D.zoomer.height() : viewSize()[1] / scaleNow()),
    center(p, h) { markView(); if (in3D()) View3D.zoomer.center(p, h); else setView2(p.x, p.y, viewSize()[1] / h); },
    /* unit '': against the whole drawing (All); 'x': against the view now; 'xp': against the paper, in a layout viewport */
    scale(n, unit) {
      if (!(n > 0)) { log('The scale factor must be greater than zero.', 'err'); return; }
      markView(); const u = (unit || '').toLowerCase(), vp = curVport(), m = this.middle();
      if (u === 'xp' && vp) { setView2(vp.cx, vp.cy, n); log(`Viewport scale ${fmtScale(vp.k)}`); return; }
      if (u === 'xp') log('nXP works inside a layout viewport; here it was taken as nX.', 'muted');
      if (u) { this.center(m, this.height() / n); return; }
      if (in3D()) { View3D.zoomer.center(m, View3D.zoomer.full() / n); return; }
      const a = wholeArea(), [w, h] = viewSize(); setView2(m.x, m.y, Math.min(w / Math.max(a.x2 - a.x1, 1e-9), h / Math.max(a.y2 - a.y1, 1e-9)) * (space.mode === 'paper' ? 1 / 1.12 : vp ? 0.95 : 0.85) * n);
    },
    rect() { const m = this.middle(), h = this.height(), [w, hh] = viewSize(); return { x: m.x, y: m.y, w: h * w / hh, h }; },
    show(r) { setView2(r.x, r.y, viewSize()[1] / r.h); },
    wholeArea,
  };

  /* ---------------- paper space ---------------- */
  function initLayout(L) {
    if (L.init) return;
    L.init = true;
    const [pw, ph] = paperSize(L), m = 10 / sheetMM(L);
    const r = { x1: m, y1: m, x2: pw - m, y2: ph - m };
    addViewportTo(L, r);
  }
  function addViewportTo(L, r) {
    const e = extents(doc.entities) || { x1: 0, y1: 0, x2: 100, y2: 100 };
    const w = Math.max(e.x2 - e.x1, 1e-9), h = Math.max(e.y2 - e.y1, 1e-9);
    const k = Math.min((r.x2 - r.x1) / w, (r.y2 - r.y1) / h) * 0.9;
    const vp = { type: 'vport', x1: r.x1, y1: r.y1, x2: r.x2, y2: r.y2, cx: (e.x1 + e.x2) / 2, cy: (e.y1 + e.y2) / 2, k, locked: false, id: doc.nextId++, layer: doc.currentLayer };
    L.ents.unshift(vp);
    return vp;
  }
  function setSpace(ns) {
    if (cmd) cancelCommand();
    selection.clear();
    space = ns;
    if (space.mode !== 'model') { const L = curLayout(); if (!L.init) { initLayout(L); } }
    if (window.View3D && View3D.syncVisibility) View3D.syncVisibility();
    syncMap(); refreshLayoutTabs(); refreshAll();
  }
  function vportAt(p) {
    const L = curLayout();
    if (!L) return null;
    for (let i = L.ents.length - 1; i >= 0; i--) { const v = L.ents[i]; if (v.type === 'vport' && isVisible(v) && p.x >= v.x1 && p.x <= v.x2 && p.y >= v.y1 && p.y <= v.y2) return v; }
    return null;
  }
  function paperPoint(sx, sy) { const Lm = mapFor(curLayout().view); return P((sx - Lm.tx) / Lm.s, (Lm.ty - sy) / Lm.s); }
  /* vp.k is units of the sheet for one unit of the drawing; what is shown and typed is paper size : real size */
  const vpUnit = (L) => Units.mm(doc) / sheetMM(L || curLayout()), fmtScale = (k, L) => Units.scaleName(k / vpUnit(L), doc), parseScale = (s, L) => { const r = Units.scale(s); return r ? r * vpUnit(L) : null; };

  /* ================================ Picking & snapping ================================ */
  /* Lazy 32x32 spatial hash grid for large drawings so pointermove pick/snap is O(1) instead of O(N). */
  const GRID_N = 32;
  let spIdx = { arr: null, n: -1, dt: -1, et: -1, sv: -1, bl: null, af: 0, grid: null };
  function ensureSpatialGrid() {
    const arr = ents(), n = arr.length;
    if (n < 80) return null;
    const af = Ent.annoFactor();
    if (spIdx.arr === arr && spIdx.n === n && spIdx.dt === docTick && spIdx.et === docEditTick && spIdx.sv === styleVersion && spIdx.bl === doc.blocks && spIdx.af === af && spIdx.grid) {
      return spIdx.grid;
    }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const boxes = new Array(n);
    for (let i = 0; i < n; i++) {
      const e = arr[i];
      if (!e || e.type === 'xline' || e.type === 'ray') continue;
      const b = bb(e);
      if (!b || !Number.isFinite(b.x1) || !Number.isFinite(b.x2) || !Number.isFinite(b.y1) || !Number.isFinite(b.y2)) continue;
      boxes[i] = b;
      if (b.x1 < minX) minX = b.x1;
      if (b.y1 < minY) minY = b.y1;
      if (b.x2 > maxX) maxX = b.x2;
      if (b.y2 > maxY) maxY = b.y2;
    }
    if (!Number.isFinite(minX) || maxX <= minX || maxY <= minY) return null;
    const cw = (maxX - minX) / GRID_N || 1, ch = (maxY - minY) / GRID_N || 1;
    const cells = new Array(GRID_N * GRID_N);
    const large = [];
    const clamp = (v, hi) => (v < 0 ? 0 : v > hi ? hi : v);
    for (let i = 0; i < n; i++) {
      const b = boxes[i];
      if (!b) { large.push(i); continue; }
      const x0 = clamp(Math.floor((b.x1 - minX) / cw), GRID_N - 1);
      const x1 = clamp(Math.floor((b.x2 - minX) / cw), GRID_N - 1);
      const y0 = clamp(Math.floor((b.y1 - minY) / ch), GRID_N - 1);
      const y1 = clamp(Math.floor((b.y2 - minY) / ch), GRID_N - 1);
      if ((x1 - x0 + 1) * (y1 - y0 + 1) > 24) { large.push(i); continue; }
      for (let y = y0; y <= y1; y++) {
        const row = y * GRID_N;
        for (let x = x0; x <= x1; x++) {
          const ci = row + x;
          (cells[ci] || (cells[ci] = [])).push(i);
        }
      }
    }
    const grid = { minX, minY, maxX, maxY, cw, ch, cells, large, stamps: new Int32Array(n), stamp: 0 };
    spIdx = { arr, n, dt: docTick, et: docEditTick, sv: styleVersion, bl: doc.blocks, af, grid };
    return grid;
  }
  function queryIndices(p, pad) {
    const g = ensureSpatialGrid();
    if (!g) return null;
    const clamp = (v, hi) => (v < 0 ? 0 : v > hi ? hi : v);
    const x0 = clamp(Math.floor((p.x - pad - g.minX) / g.cw), GRID_N - 1);
    const x1 = clamp(Math.floor((p.x + pad - g.minX) / g.cw), GRID_N - 1);
    const y0 = clamp(Math.floor((p.y - pad - g.minY) / g.ch), GRID_N - 1);
    const y1 = clamp(Math.floor((p.y + pad - g.minY) / g.ch), GRID_N - 1);
    if (++g.stamp > 0x7ffffff0) { g.stamps.fill(0); g.stamp = 1; }
    const st = g.stamp, out = [];
    for (let y = y0; y <= y1; y++) {
      const row = y * GRID_N;
      for (let x = x0; x <= x1; x++) {
        const bucket = g.cells[row + x];
        if (!bucket) continue;
        for (let k = 0; k < bucket.length; k++) {
          const idx = bucket[k];
          if (g.stamps[idx] !== st) { g.stamps[idx] = st; out.push(idx); }
        }
      }
    }
    for (let k = 0; k < g.large.length; k++) {
      const idx = g.large[k];
      if (g.stamps[idx] !== st) { g.stamps[idx] = st; out.push(idx); }
    }
    return out;
  }

  function pickAllAt(p, editableOnly) {
    const tol = CadoraCursor.reach(S) / MAP.s;
    const geomHits = [], hatchHits = [];
    const arr = ents();
    const idxs = queryIndices(p, tol);
    const pushHit = (e) => {
      const b = bb(e);
      if (p.x < b.x1 - tol || p.x > b.x2 + tol || p.y < b.y1 - tol || p.y > b.y2 + tol) return;
      const info = Ent.hitDistInfo ? Ent.hitDistInfo(e, p, tol) : { d: Ent.hitDist(e, p, tol), fillOnly: e.type === 'hatch' };
      const dEff = info.d + (e.type === 'insert' ? tol * 0.35 : 0);   // a block loses a close call against plain geometry (a sheet's lettering under the drawing)
      if (dEff < tol) ((e.type === 'hatch' || info.fillOnly) ? hatchHits : geomHits).push({ id: e.id, e, d: dEff, fillOnly: !!info.fillOnly });
    };
    if (idxs) {
      idxs.sort((a, b) => b - a);
      for (let k = 0; k < idxs.length; k++) {
        const e = arr[idxs[k]];
        if (!e || (editableOnly ? !isEditable(e) : !isVisible(e))) continue;
        pushHit(e);
      }
    } else {
      for (let i = arr.length - 1; i >= 0; i--) {
        const e = arr[i];
        if (editableOnly ? !isEditable(e) : !isVisible(e)) continue;
        pushHit(e);
      }
    }
    geomHits.sort((a, b) => a.d - b.d);
    hatchHits.sort((a, b) => a.d - b.d);
    return [...geomHits, ...hatchHits];
  }
  function pickAt(p, editableOnly) {
    const tol = CadoraCursor.reach(S) / MAP.s;
    const arr = ents();
    const idxs = queryIndices(p, tol);
    let bestGeom = null, bestGeomD = tol, bestGeomIdx = -1;
    let bestHatch = null, bestHatchD = tol, bestHatchIdx = -1;
    const checkEnt = (e, idx) => {
      if (!e || (editableOnly ? !isEditable(e) : !isVisible(e))) return;
      const b = bb(e);
      if (p.x < b.x1 - tol || p.x > b.x2 + tol || p.y < b.y1 - tol || p.y > b.y2 + tol) return;
      const info = Ent.hitDistInfo ? Ent.hitDistInfo(e, p, tol) : { d: Ent.hitDist(e, p, tol), fillOnly: e.type === 'hatch' };
      const d = info.d + (e.type === 'insert' && info.d < tol ? tol * 0.35 : 0);   // a block loses a close call against plain geometry
      if (d >= tol) return;
      if (e.type === 'hatch' || info.fillOnly) {
        if (d < bestHatchD - 1e-12 || (Math.abs(d - bestHatchD) <= 1e-12 && idx > bestHatchIdx)) { bestHatchD = d; bestHatch = e.id; bestHatchIdx = idx; }
      } else {
        if (d < bestGeomD - 1e-12 || (Math.abs(d - bestGeomD) <= 1e-12 && idx > bestGeomIdx)) { bestGeomD = d; bestGeom = e.id; bestGeomIdx = idx; }
      }
    };
    if (idxs) {
      for (let k = 0; k < idxs.length; k++) checkEnt(arr[idxs[k]], idxs[k]);
    } else {
      for (let i = arr.length - 1; i >= 0; i--) checkEnt(arr[i], i);
    }
    return bestGeom != null ? bestGeom : bestHatch;
  }
  function gripAt(sx, sy) {
    if (selection.size > 200) return null;
    for (const id of selection) {
      const e = byId(id);
      if (!e || !isEditable(e)) continue;
      const gs = Ent.planGrips(e);
      for (let i = 0; i < gs.length; i++) {
        const s = w2s(gs[i]);
        if (Math.abs(s.x - sx) <= 6 && Math.abs(s.y - sy) <= 6) return { id, index: i, x: gs[i].x, y: gs[i].y };
      }
    }
    return null;
  }
  let oneShot = null, ptMod = null, tracked = [], trackHit = null, acqTimer = null, acqKey = '';
  const SNAP_WORDS = { GCE: 'gcen', GCEN: 'gcen', END: 'end', ENDP: 'end', MID: 'mid', CEN: 'cen', INT: 'int', APP: 'appint', APPINT: 'appint', EXT: 'ext', PER: 'per', PAR: 'par', TAN: 'tan', NEA: 'nea', QUA: 'quad', QUAD: 'quad', INS: 'ins', NOD: 'node', NODE: 'node' };
  /* A flat object (circle, polygon, rectangle ...) lies as high as the first point typed for it: x,y,z puts the plane of the
     command at that height above the plane it draws on. From then on only x and y of the points count. */
  const FLAT_CMDS = new Set(['LINE', 'PLINE', 'SPLINE', 'RECTANG', 'CIRCLE', 'ARC', 'POLYGON', 'ELLIPSE', 'DONUT', 'POINT', 'TEXT', 'MTEXT', 'SLOT', 'XLINE', 'RAY', 'MLINE', 'REVCLOUD', 'WIPEOUT', 'SOLID', 'TRACE2D', 'LEADER', 'INSERT', '-INSERT', 'TABLE']);
  function toHeight(p) {
    if (!cmd || !FLAT_CMDS.has(cmd.name) || (window.FeatureMgr && FeatureMgr.isActive && FeatureMgr.isActive())) return p;      // a sketch stays on its own plane
    const z = p.z || 0, r = cmd.req || {};
    if (!r.base) {
      if (z || cmd.height) {
        const g = cmd.ground || { o: { x: 0, y: 0, z: 0 }, x: { x: 1, y: 0, z: 0 }, y: { x: 0, y: 1, z: 0 } }, n = Ent.planeNormal3(g), N = Array.isArray(n) ? n : [n.x, n.y, n.z];
        cmd.plane = z ? { o: { x: g.o.x + N[0] * z, y: g.o.y + N[1] * z, z: (g.o.z || 0) + N[2] * z }, x: { ...g.x }, y: { ...g.y } } : cmd.ground; cmd.height = z;
      }
    } else if (z && Math.abs(z - (cmd.height || 0)) > 1e-9) log(`The object is flat: this point was put level with the first one${/^P?LINE$/.test(cmd.name) ? '. For lines that rise or fall use 3DPOLY.' : '.'}`, 'muted');
    if (p.z == null) return p;
    const q = P(p.x, p.y); return p.typed ? Object.defineProperty(q, 'typed', { value: true }) : q;      // a typed distance stays marked as one
  }
  function feedPoint(p, typed) {
    oneShot = null;
    /* with several views a point that is typed counts in the plane of the view that is worked in, as a click does: x and z in Front, y and z in Right */
    if (typed && cmd && cmd.plane === undefined && !p.z && window.View3D && View3D.levelPlane && !cmd.keepSrcPlane && !cmd.steps && !View3D.SOLID_CMDS.has(cmd.name)) { const pl = View3D.levelPlane(); if (pl) cmd.plane = pl; }
    if (ptMod) {
      if (ptMod.type === 'from') {
        if (!ptMod.base) { ptMod.base = p; lastPoint = p; log('<Offset>: type @dx,dy or @dist<angle', 'muted'); updatePrompt(); return; }
        ptMod = null;
      } else if (ptMod.type === 'm2p') {
        ptMod.pts.push(p);
        if (ptMod.pts.length < 2) { log('Second point of mid:', 'muted'); return; }
        const a0 = ptMod.pts[0], b0 = ptMod.pts[1];
        p = { x: (a0.x + b0.x) / 2, y: (a0.y + b0.y) / 2, z: ((a0.z || 0) + (b0.z || 0)) / 2 }; ptMod = null;
      } else if (ptMod.type === 'tt') {
        ptMod = null;
        const flat = cmd && cmd.plane && !(window.View3D && View3D.SOLID_CMDS && View3D.SOLID_CMDS.has(cmd.name));
        const w = flat ? Ent.planeTo3D(cmd.plane, p) : { x: p.x, y: p.y, z: p.z || 0 };
        toggleTracked({ x: p.x, y: p.y, _w: { x: w.x, y: w.y, z: w.z || 0 } });
        lastPoint = p; updateCursor(); render(); updatePrompt(); return;
      } else if (ptMod.type === 'filter') {
        if (!ptMod.got) {
          ptMod.got = { x: p.x, y: p.y, z: p.z || 0 };
          const need = ['X', 'Y', 'Z'].filter((k) => !ptMod.axes.includes(k)).join('') || 'YZ';
          log(`(need ${need}):`, 'muted'); updatePrompt(); return;
        }
        const ax = ptMod.axes, g = ptMod.got;
        p = Object.assign(P(ax.includes('X') ? g.x : p.x, ax.includes('Y') ? g.y : p.y),
          (ax.includes('Z') || p.z != null || g.z) ? { z: ax.includes('Z') ? g.z : (p.z || 0) } : {});
        ptMod = null;
      }
    }
    tracked = []; trackHit = null;
    lastPoint = p;
    if (!typed) { step(p); return; }
    const q = toHeight(p); step(Object.defineProperty(q, 'keyed', { value: true }));      // typed at the keyboard: nothing may move this point
  }
  let snapOnly = null, snapPlane = null;
  const samePlane3 = (a, b) => {
    const isXY = (p) => !p || (!p.o.z && Math.abs((p.x.z || 0)) < 1e-6 && Math.abs((p.y.z || 0)) < 1e-6 && Math.abs(p.o.x) < 1e-6 && Math.abs(p.o.y) < 1e-6);
    if (!a && !b) return true;
    if (isXY(a) && isXY(b)) return true;
    if (!a || !b) return false;
    const n1 = [a.x.y * (a.y.z || 0) - (a.x.z || 0) * a.y.y, (a.x.z || 0) * a.y.x - a.x.x * (a.y.z || 0), a.x.x * a.y.y - a.x.y * a.y.x];
    const n2 = [b.x.y * (b.y.z || 0) - (b.x.z || 0) * b.y.y, (b.x.z || 0) * b.y.x - b.x.x * (b.y.z || 0), b.x.x * b.y.y - b.x.y * b.y.x];
    if (Math.abs(n1[0] * n2[0] + n1[1] * n2[1] + n1[2] * n2[2]) < 1 - 1e-5) return false;
    const d = (a.o.x - b.o.x) * n2[0] + (a.o.y - b.o.y) * n2[1] + ((a.o.z || 0) - (b.o.z || 0)) * n2[2];
    return Math.abs(d) < 1e-4;
  };
  /* the calculated snaps (intersection, perpendicular, tangent, nearest) at a point of a plane (XY by default), for the 3D view; s = pixels per unit */
  function findSnapAt(p, s, base, ignoreId, pl) {
    const m = MAP; MAP = { ...MAP, s }; snapOnly = ['int', 'appint', 'per', 'tan', 'nea']; snapPlane = pl || null;
    try { return findSnap(p, base, ignoreId); } finally { MAP = m; snapOnly = null; snapPlane = null; }
  }
  function toggleTracked(t) {      // t: { x, y, _w: world point }
    const same = (a) => (a._w && t._w ? Math.hypot(a._w.x - t._w.x, a._w.y - t._w.y, (a._w.z || 0) - (t._w.z || 0)) : G.dist(a, t)) < 1e-9;
    const i = tracked.findIndex(same);
    if (i >= 0) tracked.splice(i, 1); else { tracked.push(t); if (tracked.length > 7) tracked.shift(); }
  }
  function findSnap(p, base, ignoreId) {
    const ap = (S.aperture || 12) / MAP.s;
    let best = null, bd = ap;
    let modes = oneShot ? { [oneShot]: true } : S.osnapModes;
    if (snapOnly) modes = Object.fromEntries(snapOnly.map((k) => [k, modes[k]]));      // the 3D view asks only for the snaps it cannot find itself
    const near = [];
    const nearAll = [];
    const arr = ents();
    const idxs = queryIndices(p, ap);
    const count = idxs ? idxs.length : arr.length;
    for (let ii = 0; ii < count; ii++) {
      const e = idxs ? arr[idxs[ii]] : arr[ii];
      if (!e || !isVisible(e) || (snapOnly && (e.type === 'solid' || e.z || !samePlane3(e.plane || null, snapPlane)))) continue;
      const b = bb(e);
      if (p.x < b.x1 - ap || p.x > b.x2 + ap || p.y < b.y1 - ap || p.y > b.y2 + ap) continue;
      for (const s of snapsOf(e)) {
        if (!modes[s.k]) continue;
        if (ignoreId != null && e.id === ignoreId && s.k === 'node') continue;
        const d = G.dist(p, s);
        if (d < bd) { bd = d; best = s; }
      }
      const hd = Ent.hitDist(e, p, ap);
      if (hd < ap) {
        if (near.length < 40) near.push(e);
        nearAll.push(e);
        if (base && modes.per) for (const q of Ent.perpPoints(e, base)) { const d = G.dist(p, q); if (d < bd) { bd = d; best = { x: q.x, y: q.y, k: 'per' }; } }
        if (base && modes.tan) for (const q of Ent.tanPoints(e, base)) { const d = G.dist(p, q); if (d < bd) { bd = d; best = { x: q.x, y: q.y, k: 'tan' }; } }
      }
    }
    if (!best && modes.nea) {
      for (const e of nearAll) { const q = Ent.nearestOn(e, p); if (q) { const d = G.dist(p, q); if (d < bd) { bd = d; best = { x: q.x, y: q.y, k: 'nea' }; } } }
    }
    if ((modes.int || modes.appint) && near.length > 0) {
      const pad3 = ap * 3;
      const primNear = (pr) => {
        if (pr.k === 'seg') {
          return !(Math.max(pr.a.x, pr.b.x) < p.x - pad3 || Math.min(pr.a.x, pr.b.x) > p.x + pad3
            || Math.max(pr.a.y, pr.b.y) < p.y - pad3 || Math.min(pr.a.y, pr.b.y) > p.y + pad3);
        }
        return !(Math.abs(p.x - pr.c.x) > pr.r + pad3 || Math.abs(p.y - pr.c.y) > pr.r + pad3);
      };
      const prims = near.map((e) => geomPrimsOf(e).filter(primNear).slice(0, 60));
      for (let i = 0; i < near.length; i++) for (let j = i; j < near.length; j++) {
        for (const a of prims[i]) for (const b of prims[j]) {
          if (i === j && a === b) continue;
          if (modes.int) {
            for (const x of Ent.primInts(a, b)) {
              const d = G.dist(p, x);
              if (d < bd * 1.05) { bd = d; best = { x: x.x, y: x.y, k: 'int' }; }
            }
          }
          if (modes.appint && a.k === 'seg' && b.k === 'seg') {
            const X = G.llInt(a.a, a.b, b.a, b.b);
            if (X && X.p) {
              const d = G.dist(p, X.p);
              if (d < bd * 1.2) { bd = d; best = { x: X.p.x, y: X.p.y, k: 'appint' }; }
            }
          }
        }
      }
    }
    if (!best && modes.ext) {
      const tl = s2w(0, 0), br = s2w(W, H);
      for (const e of ents()) {
        if (!isVisible(e)) continue;
        const b = bb(e);
        if (b.x2 < tl.x || b.x1 > br.x || b.y2 < br.y || b.y1 > tl.y) continue;
        for (const pr of geomPrimsOf(e)) {
          if (pr.k !== 'seg') continue;
          const L = G.dist(pr.a, pr.b);
          if (L < 1e-9) continue;
          const u = P((pr.b.x - pr.a.x) / L, (pr.b.y - pr.a.y) / L);
          const t = G.dot(G.sub(p, pr.a), u);
          const q = P(pr.a.x + u.x * t, pr.a.y + u.y * t);
          const d = G.dist(p, q);
          if (d < bd) { bd = d; best = { x: q.x, y: q.y, k: 'ext' }; }
        }
      }
    }
    if (!best && modes.par && base) {
      for (const e of nearAll) {
        for (const pr of geomPrimsOf(e)) {
          if (pr.k !== 'seg') continue;
          const L = G.dist(pr.a, pr.b);
          if (L < 1e-9) continue;
          const u = P((pr.b.x - pr.a.x) / L, (pr.b.y - pr.a.y) / L);
          const t = G.dot(G.sub(p, base), u);
          if (Math.abs(t) > 1e-9) {
            best = { x: base.x + u.x * t, y: base.y + u.y * t, k: 'par' };
            break;
          }
        }
        if (best) break;
      }
    }
    return best;
  }
  const wantsPointReq = (r) => r && ['point', 'distance', 'angle', 'number'].includes(r.type);
  function updateCursor() {
    if (in3D()) return;      // the 3D view keeps its own cursor, snaps and tracking
    const raw = s2w(mouse.sx, mouse.sy);
    mouse.raw = raw;
    const r = cmd && cmd.req;
    snapHit = null; polarHit = null; hoverGrip = null; hoverId = null;
    let p = raw;
    if (wantsPointReq(r) && !r.screen) {      // screen: ZOOM asks for a place on the screen, no snapping or tracking
      if ((S.osnap || oneShot) && oneShot !== 'none' && !r.noSnap) snapHit = findSnap(raw, r.base || (ptMod && ptMod.base) || null, r.ignoreId);
      if (S.otrack && snapHit && !(window.View3D && View3D.active())) {      // the 3D view acquires its own points
        const key = snapHit.x.toFixed(9) + ',' + snapHit.y.toFixed(9);
        if (key !== acqKey) {
          acqKey = key; clearTimeout(acqTimer);
          const sh = { x: snapHit.x, y: snapHit.y };
          acqTimer = setTimeout(() => {
            const i = tracked.findIndex((t) => G.dist(t, sh) < 1e-9);
            if (i >= 0) tracked.splice(i, 1); else { tracked.push(sh); if (tracked.length > 7) tracked.shift(); }
            render();
          }, 420);
        }
      } else { acqKey = ''; clearTimeout(acqTimer); }
      trackHit = null;
      if ((S.otrack || tracked.length) && !snapHit && tracked.length) {
        const tolW = 8 / MAP.s;
        const angs = [0, Math.PI / 2];
        if (S.polar) for (let k = 1; k * S.polarInc < 180; k++) if ((k * S.polarInc) % 90) angs.push(G.rad(k * S.polarInc));
        const cands = [];
        for (const t of tracked) for (const an of angs) {
          const u = P(Math.cos(an), Math.sin(an));
          const d = G.dot(G.sub(raw, t), u), q = G.add(t, G.mul(u, d));
          if (G.dist(q, raw) < tolW) cands.push({ t, u, q, an, dist: G.dist(q, raw) });
        }
        if (cands.length) {
          cands.sort((x, y) => x.dist - y.dist);
          let best = { p: cands[0].q, lines: [cands[0]] };
          outer: for (let i = 0; i < cands.length; i++) for (let j = i + 1; j < cands.length; j++) {
            const A = cands[i], B = cands[j];
            if (Math.abs(G.cross(A.u, B.u)) < 1e-9) continue;
            const X = G.llInt(A.t, G.add(A.t, A.u), B.t, G.add(B.t, B.u));
            if (X && G.dist(X.p, raw) < tolW * 1.5) { best = { p: X.p, lines: [A, B] }; break outer; }
          }
          trackHit = best;
        }
      }
      if (snapHit) p = P(snapHit.x, snapHit.y);
      else if (trackHit) p = P(trackHit.p.x, trackHit.p.y);
      else {
        if (S.snap) { const q = wToUcs(p); p = ucsToW(P(Math.round(q.x / S.snapSize) * S.snapSize, Math.round(q.y / S.snapSize) * S.snapSize)); }
        if (r.base && !r.noOrtho) {
          if (S.ortho) {   // along the UCS or active ISODRAFT axes
            if (S.isoplane) {
              const isoAxes = S.isoplane === 'left' ? [Math.PI / 2, G.rad(150)] : S.isoplane === 'right' ? [Math.PI / 2, G.rad(30)] : [G.rad(30), G.rad(150)];
              const v = G.sub(p, r.base);
              let bestP = p, bestDist = Infinity;
              for (const an of isoAxes) {
                const u = P(Math.cos(an), Math.sin(an)), q = G.add(r.base, G.mul(u, G.dot(v, u)));
                const d = G.dist(p, q);
                if (d < bestDist) { bestDist = d; bestP = q; }
              }
              p = bestP;
            } else {
              const d = G.rot(G.sub(p, r.base), -ucsAng());
              p = G.add(r.base, ucsVec(Math.abs(d.x) >= Math.abs(d.y) ? P(d.x, 0) : P(0, d.y)));
            }
          } else if (S.polar && G.dist(raw, r.base) * MAP.s > 10) {
            const ang = G.angle(r.base, p), inc = G.rad(S.polarInc), ua = ucsAng();
            const k = Math.round((ang - ua) / inc) * inc + ua;
            const d = G.dist(r.base, p);
            if (Math.abs(Math.sin(ang - k)) * d * MAP.s < 10) {
              const dir = P(Math.cos(k), Math.sin(k));
              const len = G.dot(G.sub(p, r.base), dir);
              p = G.add(r.base, G.mul(dir, len));
              polarHit = { ang: k, base: r.base };
            }
          }
        }
      }
    } else if (!panDrag && (!r || r.type === 'select' || r.type === 'entity')) {
      if (!r) hoverGrip = gripAt(mouse.sx, mouse.sy);
      if (!hoverGrip && !win) hoverId = pickAt(raw, r ? r.type !== 'entity' : true) || (r && r.type === 'entity' ? pickAt(raw, false) : null);
    }
    cursor = p;
    { const q = wToUcs(p); $('#coords').textContent = `${len(q.x)}, ${len(q.y)}, ${len(0)}`; }
  }

  /* ================================ Rendering ================================ */
  let renderQueued = false, fullNeeded = false, cursorDirty = false;
  /* render(): everything may have changed. renderLight(): only the cursor, hover, grips,
     tracking or command preview moved, so a drawing can reuse its cached bitmap. */
  function render() { fullNeeded = true; queueFrame(); }
  function renderLight() { queueFrame(); }
  function queueFrame() {
    if (renderQueued) return;
    renderQueued = true;
    requestAnimationFrame(() => {
      renderQueued = false;
      if (cursorDirty) {
        cursorDirty = false;
        if (!(window.View3D && View3D.active())) {
          updateCursor(); updateTooltip();
          if (window.CadoraUX && CadoraUX.onMove) CadoraUX.onMove(mouse.sx, mouse.sy, hoverGrip, hoverId);
        }
      }
      const light = !fullNeeded; fullNeeded = false;
      draw(light);
      if (!light) noteView();
    });
  }
  /* bitmap of the model-space / paper-space drawing (without hover) for cached light redraws */
  const STATIC_CACHE_MIN = 8;
  const staticCache = { cv: null, key: '', t: 0 };
  const paperCache = { cv: null, key: '', map: null };
  let docTick = 0, docEditTick = 0, suppressHover = false, viewMovedAt = 0, settleTimer = null;
  /* zoom / pan in progress: big drawings show the cached bitmap scaled, then redraw sharp when the view stops */
  function viewMoving() {
    viewMovedAt = performance.now();
    clearTimeout(settleTimer);
    settleTimer = setTimeout(() => { viewMovedAt = 0; render(); }, 220);
  }
  function staticKey() {
    let sh = selection.size;
    if (sh && sh < 20000) for (const id of selection) sh = (sh * 31 + (+id || 0)) % 1000000007;
    const hl = api.highlight ? api.highlight.length + ':' + (api.highlight[0] || '') : '';
    return [W, H, DPR, docTick, docEditTick, styleVersion, doc.entities.length, doc.annoScale || 1, S.attDisp || 'Normal', sh, hl, S.lwt ? 1 : 0, S.grid ? 1 : 0, S.ltScale, exportMode ? 1 : 0, cmd ? cmd.name : ''].join('|');
  }

  function pathPrim(pr) {
    if (pr.k === 'seg') {
      const a = w2s(pr.a), b = w2s(pr.b);
      ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
    } else if (pr.k === 'circ' || pr.k === 'arc') {
      const c = w2s(pr.c), R = pr.px || pr.r * MAP.s;   // pr.px: a size in screen pixels (point dots)
      if (R < 0.3) return;
      if (pr.k === 'circ') { ctx.moveTo(c.x + R, c.y); ctx.arc(c.x, c.y, R, 0, G.TAU); }
      else {
        const span = G.arcSpan(pr.a1, pr.a2);
        const s = w2s(G.polar(pr.c, pr.a1, pr.r));
        ctx.moveTo(s.x, s.y);
        ctx.arc(c.x, c.y, R, -pr.a1, -pr.a1 - span, true);
      }
    }
  }
  function dashFor(e) {
    const def = LINETYPES[ltOf(e)];
    if (!def || !def.pat.length) return [];
    const k = (S.ltScale || 1) * (e.ltScale > 0 ? e.ltScale : 1) * MAP.s;
    const px = def.pat.map((v) => Math.max(v === 0 ? 1 : 1, Math.abs(v) * k));
    if (px.reduce((a, b) => a + b, 0) < 6) return [];
    return px;
  }
  const paperMode = () => space.mode !== 'model';
  /* canvas gradient for a GRADIENT hatch fill prim (linear along grad.angle, or radial from the centre) */
  function gradFill(pr) {
    const g = pr.grad, xs = [], ys = [];
    for (const l of pr.loops) for (const q of l) { const s = w2s(q); xs.push(s.x); ys.push(s.y); }
    let x1 = Infinity, x2 = -Infinity, y1 = Infinity, y2 = -Infinity;
    for (const v of xs) { if (v < x1) x1 = v; if (v > x2) x2 = v; }
    for (const v of ys) { if (v < y1) y1 = v; if (v > y2) y2 = v; }
    const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2;
    let gr;
    if (g.type === 'radial') gr = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(1, Math.hypot(x2 - x1, y2 - y1) / 2));
    else { const a = g.angle || 0, r = Math.max(1, Math.hypot(x2 - x1, y2 - y1) / 2), dx = Math.cos(a) * r, dy = -Math.sin(a) * r; gr = ctx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy); }
    gr.addColorStop(0, g.c1); gr.addColorStop(1, g.c2 || '#ffffff');
    return gr;
  }
  /* AutoCAD's own picture of an unchanged imported dimension (see Ent.dimPicture), found once per cache validity */
  const dimPicCache = new WeakMap();
  const dimPicOf = (e) => { const af = Ent.annoFactor(); let c = dimPicCache.get(e); if (!c || c.sv !== styleVersion || c.blocks !== doc.blocks || c.af !== af) { c = { pic: e._pic ? Ent.dimPicture(e) : null, sv: styleVersion, blocks: doc.blocks, af }; dimPicCache.set(e, c); } return c.pic; };
  function drawEntity(e, color, opt = {}) {
    if (e.type === 'dim' && e._pic) { const pic = dimPicOf(e); if (pic) { drawEntity(pic, color, opt); return; } }
    if (e.type === 'insert') {
      const clipped = e.clip && !e.clip.off && Array.isArray(e.clip.pts) && e.clip.pts.length >= 3;
      if (clipped) {
        ctx.save();
        ctx.beginPath();
        e.clip.pts.forEach((q, i) => { const s = w2s(e.plane ? Ent.planeTo3D(e.plane, q) : q); i ? ctx.lineTo(s.x, s.y) : ctx.moveTo(s.x, s.y); });
        ctx.closePath();
        ctx.clip();
      }
      for (const k of Ent.placedKids(e)) {
        if (layerOf(k.layer).visible === false) continue;
        let c = colorOf(k);
        if (exportMode || opt.forceDark) { if (c === '#ffffff') c = '#000000'; else if (c === '#ffff00') c = '#a89200'; }
        drawEntity(k, opt.forceColor || c, opt);
      }
      if (clipped) {
        ctx.restore();
        if (!exportMode) {
          ctx.save();
          ctx.strokeStyle = color; ctx.lineWidth = opt.width || 1;
          ctx.setLineDash(opt.dash || []);
          ctx.beginPath();
          e.clip.pts.forEach((q, i) => { const s = w2s(e.plane ? Ent.planeTo3D(e.plane, q) : q); i ? ctx.lineTo(s.x, s.y) : ctx.moveTo(s.x, s.y); });
          ctx.closePath(); ctx.stroke();
          ctx.restore();
        }
      }
      return;
    }
    const prims = viewPrimsOf(e);
    const prevAlpha = ctx.globalAlpha;
    const tr = Math.max(0, Math.min(90, +(layerOf(e.layer).transp) || 0));
    const baseAlpha = tr ? (1 - tr / 100) : 1;
    ctx.globalAlpha = prevAlpha * baseAlpha;
    ctx.strokeStyle = color; ctx.fillStyle = color;
    let lw = opt.width || 1;
    if (S.lwt && !opt.noLw) lw = Math.max(lw, Math.min(12, lwOf(e) * 4));
    ctx.lineWidth = lw;
    ctx.setLineDash(opt.dash || (e.type === 'dim' || e.type === 'text' ? [] : dashFor(e)));
    ctx.beginPath();
    const own = (pr) => pr.color && pr.k !== 'text';     // a prim with its own colour (dimension style colours) is drawn after the rest
    for (const pr of prims) if (!own(pr)) pathPrim(pr);
    ctx.stroke();
    ctx.setLineDash([]);
    {
      const byClr = new Map();
      for (const pr of prims) if (own(pr)) { const c = (exportMode && pr.color === '#ffffff') ? '#000000' : pr.color; if (!byClr.has(c)) byClr.set(c, []); byClr.get(c).push(pr); }
      for (const [c, list] of byClr) {
        ctx.strokeStyle = c; ctx.fillStyle = c; ctx.beginPath();
        for (const pr of list) pathPrim(pr);
        ctx.stroke();
        for (const pr of list) {
          if (pr.k === 'tri' || pr.k === 'fill') {
            ctx.beginPath();
            for (const l of (pr.k === 'tri' ? [pr.pts] : pr.loops)) l.forEach((q, i) => { const s = w2s(q); i ? ctx.lineTo(s.x, s.y) : ctx.moveTo(s.x, s.y); });
            ctx.closePath(); ctx.fill('evenodd');
          }
        }
      }
      ctx.strokeStyle = color; ctx.fillStyle = color;
    }
    for (const pr of prims) {
      if (own(pr)) continue;
      if (pr.k === 'fill') {
        ctx.beginPath();
        for (const l of pr.loops) l.forEach((q, i) => { const s = w2s(q); i ? ctx.lineTo(s.x, s.y) : ctx.moveTo(s.x, s.y); });
        ctx.closePath();
        if (opt.dash) ctx.globalAlpha = prevAlpha * baseAlpha * 0.55;
        if (pr.mask) ctx.fillStyle = (exportMode || paperMode()) ? '#ffffff' : '#212830';
        else if (pr.grad && !opt.forceColor && !opt.dash) ctx.fillStyle = gradFill(pr);
        ctx.fill('evenodd');
        ctx.fillStyle = color;
        ctx.globalAlpha = prevAlpha * baseAlpha;
        if (opt.dash) { ctx.setLineDash(opt.dash); ctx.lineWidth = 1.5; ctx.stroke(); ctx.setLineDash([]); }
      } else if (pr.k === 'tri') {
        ctx.beginPath();
        pr.pts.forEach((q, i) => { const s = w2s(q); i ? ctx.lineTo(s.x, s.y) : ctx.moveTo(s.x, s.y); });
        ctx.closePath(); ctx.fill();
      } else if (pr.k === 'text') {
        const px = pr.h * MAP.s, s = w2s(pr.p);
        if (px < 2.5) {
          const e2 = w2s(G.polar(pr.p, pr.rot, pr.h * 0.62 * String(pr.s).length * (pr.wf || 1)));
          ctx.globalAlpha = prevAlpha * baseAlpha * 0.5; ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(e2.x, e2.y); ctx.stroke(); ctx.globalAlpha = prevAlpha * baseAlpha;
          continue;
        }
        if (pr.shx && typeof SHXFonts !== 'undefined' && SHXFonts.canDraw(pr.s)) {
          const lay = SHXFonts.layout(pr.s, pr.h, pr.shx, { wf: pr.wf || 1, align: pr.align || 'left', rot: pr.rot || 0, x: pr.p.x, y: pr.p.y, italic: !!pr.italic });
          ctx.save();
          if (pr.color) ctx.strokeStyle = pr.color;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.lineWidth = Math.max(0.65, px * (pr.bold ? 0.095 : lay.strokeRatio));
          ctx.beginPath();
          for (const pl of lay.polylines) {
            for (let i = 0; i < pl.length; i++) {
              const pt = w2s(pl[i]);
              if (i === 0) ctx.moveTo(pt.x, pt.y);
              else ctx.lineTo(pt.x, pt.y);
            }
          }
          ctx.stroke();
          ctx.restore();
          continue;
        }
        ctx.save();
        ctx.translate(s.x, s.y); ctx.rotate(-pr.rot);
        if (pr.wf && pr.wf !== 1) ctx.scale(pr.wf, 1);
        ctx.font = `${pr.italic ? 'italic ' : ''}${pr.bold ? 'bold ' : ''}${px}px ${Ent.fontCss(pr.font)}`;
        ctx.textAlign = pr.align || 'left'; ctx.textBaseline = 'alphabetic';
        if (pr.color) { ctx.fillStyle = pr.color; ctx.strokeStyle = pr.color; }
        ctx.fillText(pr.s, 0, 0);
        if (opt.width > 1) { ctx.lineWidth = 0.6; ctx.strokeText(pr.s, 0, 0); }
        ctx.restore();
      }
    }
    ctx.globalAlpha = prevAlpha;
  }

  function drawGrid() {
    let g = S.gridSize;
    if (g <= 0) return;
    while (g * MAP.s < 12) g *= 5;
    const tl = s2w(0, 0), br = s2w(W, H);
    const x0 = Math.floor(tl.x / g) * g, y0 = Math.floor(br.y / g) * g;
    const major = g * 5;
    const lines = (isMajor) => {
      ctx.beginPath();
      for (let x = x0; x <= br.x; x += g) {
        const m = Math.abs(Math.round(x / major) * major - x) < g * 1e-6;
        if (m !== isMajor) continue;
        const sx = Math.round(w2s(P(x, 0)).x) + 0.5;
        ctx.moveTo(sx, 0); ctx.lineTo(sx, H);
      }
      for (let y = y0; y <= tl.y; y += g) {
        const m = Math.abs(Math.round(y / major) * major - y) < g * 1e-6;
        if (m !== isMajor) continue;
        const sy = Math.round(w2s(P(0, y)).y) + 0.5;
        ctx.moveTo(0, sy); ctx.lineTo(W, sy);
      }
      ctx.stroke();
    };
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#283039'; lines(false);
    ctx.strokeStyle = '#343e4b'; lines(true);
    const o = w2s(P(0, 0));
    ctx.strokeStyle = '#6b2f33'; ctx.beginPath(); ctx.moveTo(0, Math.round(o.y) + 0.5); ctx.lineTo(W, Math.round(o.y) + 0.5); ctx.stroke();
    ctx.strokeStyle = '#2f6b3a'; ctx.beginPath(); ctx.moveTo(Math.round(o.x) + 0.5, 0); ctx.lineTo(Math.round(o.x) + 0.5, H); ctx.stroke();
  }

  function drawUCS() {
    let x = 26, y = H - 58;
    const L = 44, u = ucs();
    ctx.save();
    if (u) {   // drawn at the UCS origin when it is on screen, rotated with the UCS
      const o = w2s(P(u.ox, u.oy));
      if (S.ucsIconOrigin !== false && o.x > 30 && o.x < W - 80 && o.y > 70 && o.y < H - 30) { x = o.x; y = o.y; }
      ctx.translate(x, y); ctx.rotate(-ucsAng()); ctx.translate(-x, -y);
    }
    ctx.lineWidth = 2;
    ctx.strokeStyle = ctx.fillStyle = '#d94c4c';
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + L, y); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + L + 8, y); ctx.lineTo(x + L - 1, y - 4.5); ctx.lineTo(x + L - 1, y + 4.5); ctx.fill();
    ctx.strokeStyle = ctx.fillStyle = '#4fbf63';
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - L); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x, y - L - 8); ctx.lineTo(x - 4.5, y - L + 1); ctx.lineTo(x + 4.5, y - L + 1); ctx.fill();
    ctx.fillStyle = '#9aa3af'; ctx.fillRect(x - 3, y - 3, 6, 6);
    ctx.font = 'bold 12px Arial'; ctx.fillStyle = '#d94c4c'; ctx.fillText('X', x + L + 11, y + 4);
    ctx.fillStyle = '#4fbf63'; ctx.fillText('Y', x - 4, y - L - 12);
    if (!u) { ctx.fillStyle = '#9aa3af'; ctx.font = '9px Arial'; ctx.fillText('W', x + 6, y - 6); }
    ctx.restore();
  }

  const ctx2d = () => ctx;
  function drawSnapMarker(s, ctx = ctx2d(), p = w2s(s)) {
    const r = 6;
    ctx.strokeStyle = '#2fd6ff'; ctx.lineWidth = 2;
    ctx.beginPath();
    switch (s.k) {
      case 'end': ctx.rect(p.x - r, p.y - r, 2 * r, 2 * r); break;
      case 'mid': ctx.moveTo(p.x, p.y - r - 1); ctx.lineTo(p.x + r + 1, p.y + r); ctx.lineTo(p.x - r - 1, p.y + r); ctx.closePath(); break;
      case 'cen': ctx.arc(p.x, p.y, r, 0, G.TAU); break;
      case 'gcen': ctx.arc(p.x, p.y, r, 0, G.TAU); ctx.moveTo(p.x + 1.5, p.y); ctx.arc(p.x, p.y, 1.5, 0, G.TAU); break;
      case 'quad': ctx.moveTo(p.x, p.y - r - 1); ctx.lineTo(p.x + r + 1, p.y); ctx.lineTo(p.x, p.y + r + 1); ctx.lineTo(p.x - r - 1, p.y); ctx.closePath(); break;
      case 'int': ctx.moveTo(p.x - r, p.y - r); ctx.lineTo(p.x + r, p.y + r); ctx.moveTo(p.x + r, p.y - r); ctx.lineTo(p.x - r, p.y + r); break;
      case 'per': ctx.moveTo(p.x - r, p.y - r); ctx.lineTo(p.x - r, p.y + r); ctx.lineTo(p.x + r, p.y + r); ctx.moveTo(p.x - r, p.y); ctx.lineTo(p.x, p.y); ctx.lineTo(p.x, p.y + r); break;
      case 'tan': ctx.arc(p.x, p.y, r, 0, G.TAU); ctx.moveTo(p.x - r, p.y - r); ctx.lineTo(p.x + r, p.y - r); break;
      case 'nea': ctx.moveTo(p.x - r, p.y - r); ctx.lineTo(p.x + r, p.y - r); ctx.lineTo(p.x - r, p.y + r); ctx.lineTo(p.x + r, p.y + r); ctx.closePath(); break;
      case 'ins': ctx.rect(p.x - r, p.y - r, r, r); ctx.rect(p.x, p.y, r, r); break;
      default: ctx.arc(p.x, p.y, r, 0, G.TAU); ctx.moveTo(p.x - r, p.y - r); ctx.lineTo(p.x + r, p.y + r); ctx.moveTo(p.x + r, p.y - r); ctx.lineTo(p.x - r, p.y + r);
    }
    ctx.stroke();
    const names = { gcen: 'Geometric Center', end: 'Endpoint', mid: 'Midpoint', cen: 'Center', quad: 'Quadrant', int: 'Intersection', appint: 'Apparent Intersection', ext: 'Extension', node: 'Node', per: 'Perpendicular', par: 'Parallel', tan: 'Tangent', nea: 'Nearest', ins: 'Insertion' };
    label(names[s.k] || s.k, p.x + 12, p.y - 32, '#2fd6ff', ctx);
  }
  function label(text, x, y, color, ctx = ctx2d()) {
    ctx.font = '11.5px Segoe UI, Arial';
    const tw = ctx.measureText(text).width;
    ctx.fillStyle = 'rgba(28,33,41,.95)'; ctx.fillRect(x, y, tw + 10, 18);
    ctx.strokeStyle = '#4a5566'; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, tw + 9, 17);
    ctx.fillStyle = color; ctx.fillText(text, x + 5, y + 13);
  }

  /* read-only graphics for objects kept verbatim from DXF/DWG (MLINE, 3DFACE, MULTILEADER, TABLE ...) */
  /* the verbatim paper-space records of one layout (by the block record that owned them in the file) */
  const layoutRawCache = new WeakMap();
  function layoutRaw(L) {
    const all = doc.dxfRaw && doc.dxfRaw.paper;
    if (!L || !all || !all.length) return null;
    const hit = layoutRawCache.get(L);
    if (hit && hit.all === all && hit.n === all.length) return hit.list;
    const first = (doc.layouts || [])[0] === L;
    let list = all.filter((r) => (L.dxfRec ? String(r.owner || '').toUpperCase() === L.dxfRec || (!r.owner && first) : first));
    if (L.dxfShift && (L.dxfShift.x || L.dxfShift.y)) {   // the sheet was moved onto the paper when it was opened
      const m = G.mTranslate(L.dxfShift.x, L.dxfShift.y), src = list;
      list = { shifted: src, m };
    }
    layoutRawCache.set(L, { all, n: all.length, list });
    return list;
  }
  const shiftedCache = new WeakMap();
  /* display objects for verbatim records: model space by default, or a layout's list from layoutRaw() */
  function proxyEnts(raw) {
    if (raw === undefined) raw = doc.dxfRaw && doc.dxfRaw.entities;
    if (!raw || !window.DxfProxy) return [];
    if (raw.shifted) {
      const src = DxfProxy.ents(raw.shifted, doc), hit = shiftedCache.get(raw);
      const out = hit && hit.src === src ? hit.out : src.map((e) => Ent.transform(e, raw.m));
      shiftedCache.set(raw, { src, out });
      return out;
    }
    return raw.length ? DxfProxy.ents(raw, doc) : [];
  }
  function drawProxies(raw, onPaper) {
    const list = proxyEnts(raw);
    drawImages(list);   // pictures kept in the file (OLE) go under the lines
    for (const e of list) {
      if (layerOf(e.layer).visible === false) continue;
      let col = colorOf(e);
      if (exportMode || onPaper) { if (col === '#ffffff') col = '#000000'; else if (col === '#ffff00') col = '#a89200'; }
      drawEntity(e, col, { noLw: true, forceDark: !!onPaper });
    }
  }
  function drawList(list, onPaper, current) {
    const batches = new Map();
    const tl = s2w(0, 0), br = s2w(W, H);
    const vr = { x1: tl.x, y1: br.y, x2: br.x, y2: tl.y };
    const hl = new Set(api.highlight || []);
    const flush = () => {      // one stroke per colour / linetype / lineweight
      for (const g of batches.values()) {
        ctx.strokeStyle = g.col; ctx.lineWidth = g.lw; ctx.setLineDash(g.dash);
        ctx.beginPath();
        for (const e of g.ents) for (const pr of e.plane ? viewPrimsOf(e) : primsOf(e)) pathPrim(pr);
        ctx.stroke();
      }
      batches.clear();
      ctx.setLineDash([]);
    };
    for (const e of list) {
      if (e.type === 'vport') continue;
      if (!isVisible(e)) continue;
      const b = bb(e);
      if (b.x2 < vr.x1 || b.x1 > vr.x2 || b.y2 < vr.y1 || b.y1 > vr.y2) continue;
      let col = colorOf(e);
      if (exportMode || onPaper) { if (col === '#ffffff') col = '#000000'; else if (col === '#ffff00') col = '#a89200'; }
      const special = current && !exportMode && (selection.has(e.id) || hl.has(e.id) || (e.id === hoverId && !suppressHover) || +(layerOf(e.layer).transp) > 0);
      if (!special && BATCH_TYPES.has(e.type)) {
        if ((b.x2 - b.x1) * MAP.s < 0.4 && (b.y2 - b.y1) * MAP.s < 0.4) continue;      // sub-pixel: skip
        const dash = dashFor(e);
        const lw = S.lwt ? Math.max(1, Math.min(12, lwOf(e) * 4)) : 1;
        const key = col + '|' + dash.join(',') + '|' + lw;
        let g = batches.get(key);
        if (!g) { g = { col, dash, lw, ents: [] }; batches.set(key, g); }
        g.ents.push(e);
        continue;
      }
      if (e.type === 'wipeout' || (e.type === 'insert' && e.hasMask)) flush();   // a wipeout covers what was drawn before it
      if (exportMode || !current) { drawEntity(e, col, { forceDark: onPaper }); continue; }
      const sel = selection.has(e.id) || hl.has(e.id);
      if (sel) drawEntity(e, col, { dash: [6, 4], width: 1.5, noLw: false, forceDark: onPaper });
      else if (e.id === hoverId && !suppressHover) drawEntity(e, col, { width: 2.6, forceDark: onPaper });
      else drawEntity(e, col, { forceDark: onPaper });
    }
    flush();
  }
  const BATCH_TYPES = new Set(['line', 'pline', 'circle', 'arc', 'ellipse', 'spline']);
  const primCache = new WeakMap();
  const primsOf = (e) => { const af = Ent.annoFactor(); let c = primCache.get(e); if (!c || c.sv !== styleVersion || c.blocks !== doc.blocks || c.af !== af) { c = { p: Ent.prims(e), sv: styleVersion, blocks: doc.blocks, af }; primCache.set(e, c); } return c.p; };
  /* Pictures inside block references (a seal or logo in a title block, a nested block's pictures) are found once
     per expansion of the reference. */
  const kidPicCache = new WeakMap();
  function picsInInsert(e, depth) {
    const kids = Ent.children(e);
    let r = kidPicCache.get(kids);
    if (!r) {
      r = [];
      for (const k of kids) {
        if (k.type === 'image') r.push(k);
        else if (k.type === 'insert' && depth < 6) for (const x of picsInInsert(k, depth + 1)) r.push(x);
      }
      kidPicCache.set(kids, r);
    }
    return r;
  }
  function drawPicture(e) {
    const img = imageFor(e.src);
    if (!img || !img.complete || !img.naturalWidth) return;
    const p = w2s(P(e.x, e.y)), s = MAP.s;
    ctx.save();
    if (e.clip && !e.clip.off && Array.isArray(e.clip.pts) && e.clip.pts.length >= 3) {
      ctx.beginPath();
      e.clip.pts.forEach((q, i) => { const sp = w2s(q); i ? ctx.lineTo(sp.x, sp.y) : ctx.moveTo(sp.x, sp.y); });
      ctx.closePath();
      ctx.clip();
    }
    ctx.translate(p.x, p.y); ctx.rotate(-(e.rot || 0));
    ctx.globalAlpha = e.fade != null ? 1 - e.fade / 100 : 1;
    ctx.drawImage(img, 0, -e.h * s, e.w * s, e.h * s);
    ctx.restore();
  }
  function drawImages(list) {
    let vr = null;
    for (const e of list) {
      if (e.type === 'image') { if (isVisible(e)) drawPicture(e); continue; }
      if (e.type !== 'insert' || !isVisible(e)) continue;
      if (!vr) { const tl = s2w(0, 0), br = s2w(W, H); vr = { x1: tl.x, y1: br.y, x2: br.x, y2: tl.y }; }
      const b = bb(e);   // only references in view are opened
      if (b.x2 < vr.x1 || b.x1 > vr.x2 || b.y2 < vr.y1 || b.y1 > vr.y2) continue;
      for (const k of picsInInsert(e, 0)) if (isVisible(k)) drawPicture(k);
    }
  }
  const annoModel = () => (doc.annoScale > 0 ? doc.annoScale : 1);
  /* annotation factor for the space being worked in (used by picking, snapping and grips between frames) */
  const scaleLabel = (f) => (f >= 1 ? `1:${+f.toFixed(4)}` : `${+(1 / f).toFixed(4)}:1`);
  function workAnno() {
    const f = space.mode === 'model' ? annoModel() : space.mode === 'mspace' && curVport() ? 1 / curVport().k : 1;
    Ent.setAnnoFactor(f);
    const b = document.getElementById('annoBtn'), t = space.mode === 'paper' ? '1:1' : scaleLabel(f);
    if (b && b.textContent !== t) b.textContent = t;
  }
  const ANNO_SCALES = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500, 1000, 0.5, 0.2, 0.1];
  function draw(light) {
    if (window.View3D && View3D.active()) { Ent.setAnnoFactor(annoModel()); View3D.draw(); if (window.Dim3DOverlay) Dim3DOverlay.sync(); return; }
    try { drawInner(!!light); } finally { workAnno(); if (window.Dim3DOverlay) Dim3DOverlay.sync(); }
  }
  function drawHoverFast(e) {
    if (!e || !isVisible(e) || e.type === 'vport') return;
    const heavy = (e.type === 'insert' && Ent.children(e).length > 200) || (e.type === 'hatch' && viewPrimsOf(e).length > 200);
    if (heavy) {
      const b = bb(e);
      if (b) {
        const p1 = w2s(P(b.x1, b.y2)), p2 = w2s(P(b.x2, b.y1));
        ctx.save();
        ctx.strokeStyle = colorOf(e);
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.strokeRect(p1.x, p1.y, p2.x - p1.x, p2.y - p1.y);
        ctx.restore();
        return;
      }
    }
    drawEntity(e, colorOf(e), { width: 2.6 });
  }

  function drawInner(light) {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    Ent.setAnnoFactor(annoModel());
    if (space.mode === 'model') {
      syncMap();
      const big = !exportMode && (doc.entities.length >= STATIC_CACHE_MIN || doc.entities.some((e) => e && (e.type === 'insert' || e.type === 'hatch' || e.type === 'spline' || e.type === 'table' || e.type === 'dim')));
      const key = big ? staticKey() : '';
      const now = performance.now();
      const C = staticCache, sameView = C.map && C.map.s === MAP.s && C.map.tx === MAP.tx && C.map.ty === MAP.ty;
      if (big && C.cv && C.key === key && sameView && light) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(C.cv, 0, 0);
        ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      } else if (big && C.cv && C.key === key && !sameView && now - viewMovedAt < 200) {
        const k = MAP.s / C.map.s;
        ctx.fillStyle = '#212830'; ctx.fillRect(0, 0, W, H);
        ctx.setTransform(k, 0, 0, k, (MAP.tx - C.map.tx * k) * DPR, (MAP.ty - C.map.ty * k) * DPR);
        ctx.drawImage(C.cv, 0, 0);
        ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      } else {
        suppressHover = big;
        try {
          ctx.fillStyle = exportMode ? '#ffffff' : '#212830';
          ctx.fillRect(0, 0, W, H);
          if (S.grid && !exportMode) drawGrid();
          drawImages(doc.entities);
          drawProxies();
          drawList(doc.entities, false, true);
        } finally { suppressHover = false; }
        if (big) {
          const c = staticCache.cv || (staticCache.cv = document.createElement('canvas'));
          if (c.width !== canvas.width || c.height !== canvas.height) { c.width = canvas.width; c.height = canvas.height; }
          const cx = c.getContext('2d');
          cx.setTransform(1, 0, 0, 1, 0, 0); cx.clearRect(0, 0, c.width, c.height); cx.drawImage(canvas, 0, 0);
          staticCache.key = key; staticCache.t = now; staticCache.map = { s: MAP.s, tx: MAP.tx, ty: MAP.ty };
        } else if (staticCache.cv) { staticCache.cv = null; staticCache.key = ''; }
      }
      if (big && hoverId != null && !selection.has(hoverId)) drawHoverFast(byId(hoverId));   // hover drawn over the cached bitmap
    } else {
      const L = curLayout(), [pw, ph] = paperSize(L);
      syncMap();
      const Lm = mapFor(L.view);
      MAP = Lm;
      const P0 = paperCache;
      const pk = !exportMode ? [W, H, DPR, docTick, docEditTick, styleVersion, space.mode, space.li, space.vid || '', doc.entities.length, L.ents.length, doc.annoScale || 1, S.lwt ? 1 : 0, selection.size, cmd ? cmd.name : ''].join('|') : '';
      const samePView = P0.map && P0.map.s === Lm.s && P0.map.tx === Lm.tx && P0.map.ty === Lm.ty;
      if (!exportMode && light && P0.cv && P0.key === pk && samePView) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(P0.cv, 0, 0);
        ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      } else {
        suppressHover = !exportMode;
        try {
          ctx.fillStyle = '#3b414b'; ctx.fillRect(0, 0, W, H);
          const a = w2s(P(0, ph)), b = w2s(P(pw, 0));
          ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(a.x + 5, a.y + 5, b.x - a.x, b.y - a.y);
          ctx.fillStyle = '#ffffff'; ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
          const q5 = 5 / sheetMM(L), m1 = w2s(P(q5, ph - q5)), m2 = w2s(P(pw - q5, q5));
          ctx.strokeStyle = '#9aa3af'; ctx.setLineDash([4, 4]); ctx.lineWidth = 1; ctx.strokeRect(m1.x + 0.5, m1.y + 0.5, m2.x - m1.x, m2.y - m1.y); ctx.setLineDash([]);
          for (const vp of L.ents) {
            if (vp.type !== 'vport' || !isVisible(vp)) continue;
            const p1 = w2s(P(vp.x1, vp.y2)), p2 = w2s(P(vp.x2, vp.y1));
            ctx.save(); ctx.beginPath();
            if (vp.clipN && vp.clipN.length >= 3) { vp.clipN.forEach(([u, v], i) => { const q = w2s(P(vp.x1 + u * (vp.x2 - vp.x1), vp.y1 + v * (vp.y2 - vp.y1))); if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); }); ctx.closePath(); }
            else ctx.rect(p1.x, p1.y, p2.x - p1.x, p2.y - p1.y);
            ctx.clip();
            MAP = vpMap(Lm, vp);
            Ent.setAnnoFactor(vp.k > 0 ? 1 / vp.k : 1);   // annotative objects follow each viewport's scale
            drawImages(doc.entities);
            drawProxies(undefined, true);
            drawList(doc.entities, true, space.mode === 'mspace' && space.vid === vp.id);
            ctx.restore();
            MAP = Lm;
          }
          Ent.setAnnoFactor(1);
          drawImages(L.ents);
          drawProxies(layoutRaw(L), true);
          drawList(L.ents, true, space.mode === 'paper');
        } finally { suppressHover = false; }
        if (!exportMode) {
          const c = P0.cv || (P0.cv = document.createElement('canvas'));
          if (c.width !== canvas.width || c.height !== canvas.height) { c.width = canvas.width; c.height = canvas.height; }
          const cx = c.getContext('2d');
          cx.setTransform(1, 0, 0, 1, 0, 0); cx.clearRect(0, 0, c.width, c.height); cx.drawImage(canvas, 0, 0);
          P0.key = pk; P0.map = { s: Lm.s, tx: Lm.tx, ty: Lm.ty };
        }
      }
      if (!exportMode && hoverId != null && !selection.has(hoverId)) {
        if (space.mode === 'paper') {
          drawHoverFast(L.ents.find((x) => x.id === hoverId));
        } else if (space.mode === 'mspace') {
          const vp = L.ents.find((x) => x.type === 'vport' && x.id === space.vid);
          const e = byId(hoverId);
          if (vp && isVisible(vp) && e && isVisible(e)) {
            const p1 = w2s(P(vp.x1, vp.y2)), p2 = w2s(P(vp.x2, vp.y1));
            ctx.save(); ctx.beginPath();
            if (vp.clipN && vp.clipN.length >= 3) { vp.clipN.forEach(([u, v], i) => { const q = w2s(P(vp.x1 + u * (vp.x2 - vp.x1), vp.y1 + v * (vp.y2 - vp.y1))); if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); }); ctx.closePath(); }
            else ctx.rect(p1.x, p1.y, p2.x - p1.x, p2.y - p1.y);
            ctx.clip();
            MAP = vpMap(Lm, vp);
            Ent.setAnnoFactor(vp.k > 0 ? 1 / vp.k : 1);
            drawHoverFast(e);
            ctx.restore();
            MAP = Lm;
            Ent.setAnnoFactor(1);
          }
        }
      }
      for (const vp of L.ents) {
        if (vp.type !== 'vport' || !isVisible(vp)) continue;
        const p1 = w2s(P(vp.x1, vp.y2)), p2 = w2s(P(vp.x2, vp.y1));
        const active = space.mode === 'mspace' && space.vid === vp.id;
        const sel = space.mode === 'paper' && selection.has(vp.id);
        ctx.strokeStyle = active ? '#1f6fd1' : sel ? '#1f6fd1' : (vp.id === hoverId && space.mode === 'paper' ? '#333' : '#555');
        ctx.lineWidth = active ? 3 : sel ? 2 : 1;
        ctx.setLineDash(sel ? [6, 4] : []);
        if (vp.clipN && vp.clipN.length >= 3) {
          ctx.beginPath();
          vp.clipN.forEach(([u, v], i) => { const q = w2s(P(vp.x1 + u * (vp.x2 - vp.x1), vp.y1 + v * (vp.y2 - vp.y1))); if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); });
          ctx.closePath(); ctx.stroke();
        } else ctx.strokeRect(p1.x + 0.5, p1.y + 0.5, p2.x - p1.x, p2.y - p1.y);
        ctx.setLineDash([]);
      }
      syncMap();
    }
    if (exportMode) return;
    if (window.Cons && space.mode === 'model') Cons.draw(ctx, w2s, doc, S);
    drawBlockEditorFrame();

    if (!cmd || cmd.name === 'GRIP' || api.gripIds) {
      const gripIds = cmd && cmd.name !== 'GRIP' && api.gripIds ? api.gripIds : selection;   // a command may show the grips of what it edits (ARRAY)
      if (gripIds.size <= 200) for (const id of gripIds) {
        const e = byId(id); if (!e) continue;
        for (const g of Ent.planGrips(e)) {
          const s = w2s(g);
          const hot = hoverGrip && G.dist(hoverGrip, g) < 1e-9;
          ctx.fillStyle = hot ? '#ff3b3b' : '#1f6fff';
          ctx.strokeStyle = '#e8eef8'; ctx.lineWidth = 1;
          if (g.shape === 'diamond') {   // circle quadrants
            ctx.beginPath(); ctx.moveTo(s.x, s.y - 6); ctx.lineTo(s.x + 6, s.y); ctx.lineTo(s.x, s.y + 6); ctx.lineTo(s.x - 6, s.y); ctx.closePath();
            ctx.fill(); ctx.stroke();
          } else {
            ctx.fillRect(s.x - 4.5, s.y - 4.5, 9, 9);
            ctx.strokeRect(s.x - 4.5, s.y - 4.5, 9, 9);
          }
        }
      }
    }

    const r = cmd && cmd.req;
    if (polarHit && mouse.inside) {
      const a = w2s(polarHit.base);
      const far = w2s(G.polar(polarHit.base, polarHit.ang, (W + H) / MAP.s * 2));
      ctx.strokeStyle = '#3fd36b'; ctx.setLineDash([2, 4]); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(far.x, far.y); ctx.stroke(); ctx.setLineDash([]);
    }
    if (cmd && cmd.req && wantsPointReq(cmd.req) && (S.otrack || tracked.length)) {
      ctx.strokeStyle = '#3fd36b'; ctx.lineWidth = 1.5;
      for (const t of tracked) { const s = w2s(t); ctx.beginPath(); ctx.moveTo(s.x - 4, s.y); ctx.lineTo(s.x + 4, s.y); ctx.moveTo(s.x, s.y - 4); ctx.lineTo(s.x, s.y + 4); ctx.stroke(); }
      if (trackHit && mouse.inside) {
        ctx.setLineDash([2, 4]); ctx.lineWidth = 1;
        for (const l of trackHit.lines) { const a = w2s(G.add(l.t, G.mul(l.u, -(W + H) / MAP.s * 2))), b = w2s(G.add(l.t, G.mul(l.u, (W + H) / MAP.s * 2))); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
        ctx.setLineDash([]);
      }
    }
    let previewEnts = [];
    if (cmd && api.preview && mouse.inside) {
      let temp = [];
      try { temp = api.preview(cursor) || []; } catch (err) { console.error(err); }
      previewEnts = temp;
      for (const t of temp) drawEntity({ ...t, layer: t.layer || doc.currentLayer }, t._color || '#f2c66d', { noLw: true, dash: t._dash, width: t._width, forceColor: !!t._color });
    }
    if (r && r.base && mouse.inside && wantsPointReq(r)) {
      const a = w2s(r.base), b = w2s(cursor);
      ctx.strokeStyle = 'rgba(242,198,109,.5)'; ctx.setLineDash([4, 4]); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.setLineDash([]);
    }

    if (win && win.fence && win.drag && win.path.length > 1) {
      ctx.beginPath(); win.path.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.strokeStyle = '#ff6b6b'; ctx.setLineDash([6, 4]); ctx.lineWidth = 1.5; ctx.stroke(); ctx.setLineDash([]);
    } else if (win && win.drag && win.path.length > 1) {
      const first = win.path.find(([x]) => Math.abs(x - win.sx) > 4);
      const crossing = first ? first[0] < win.sx : false;
      ctx.beginPath(); win.path.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath();
      ctx.fillStyle = crossing ? 'rgba(60,190,90,.18)' : 'rgba(60,120,255,.18)'; ctx.fill();
      ctx.strokeStyle = crossing ? '#46c86e' : '#4682ff'; ctx.setLineDash(crossing ? [5, 4] : []); ctx.lineWidth = 1; ctx.stroke(); ctx.setLineDash([]);
    } else if (win && mouse.inside) {
      const crossing = win.fence || mouse.sx < win.sx;
      const x = Math.min(win.sx, mouse.sx), y = Math.min(win.sy, mouse.sy), w = Math.abs(mouse.sx - win.sx), h = Math.abs(mouse.sy - win.sy);
      ctx.fillStyle = crossing ? 'rgba(60,190,90,.18)' : 'rgba(60,120,255,.18)';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = crossing ? '#46c86e' : '#4682ff'; ctx.lineWidth = 1;
      ctx.setLineDash(crossing ? [5, 4] : []); ctx.strokeRect(x + 0.5, y + 0.5, w, h); ctx.setLineDash([]);
    }

    if (S.ucsIcon) drawUCS();
    { const wl = document.querySelector('.vc-wcs'), t = doc.ucs ? 'UCS ▾' : 'WCS ▾'; if (wl && wl.textContent !== t) wl.textContent = t; }

    if (mouse.inside && !panDrag) {
      const c = w2s(cursor);
      const wantsPick = r && (r.type === 'select' || r.type === 'entity');
      const wantsPoint = wantsPointReq(r);
      const u0 = P(cursor.x, cursor.y), ax = (v) => { const a = w2s(P(u0.x + v.x, u0.y + v.y)); return [a.x - c.x, a.y - c.y]; };
      CadoraCursor.draw(ctx, { x: c.x, y: c.y, w: W, h: H, S, pick: wantsPick, point: wantsPoint, bg: space.mode === 'model' ? CadoraCursor.MODEL : CadoraCursor.PAPER, axes: [[...ax(ucsVec(P(1, 0))), 'x'], [...ax(ucsVec(P(0, 1))), 'y']] });
      if (snapHit) drawSnapMarker(snapHit);
      else if (trackHit) {
        const l = trackHit.lines[0];
        const txt = trackHit.lines.length > 1 ? 'Intersection of tracking paths' : `Tracking: ${len(G.dist(l.t, trackHit.p))} < ${+G.deg(G.normAng(Math.atan2(trackHit.p.y - l.t.y, trackHit.p.x - l.t.x))).toFixed(1)}°`;
        label(txt, c.x + 14, c.y - 34, '#3fd36b');
      } else if (polarHit) {
        const d = G.dist(polarHit.base, cursor);
        label(`Polar: ${len(d)} < ${+G.deg(G.normAng(polarHit.ang)).toFixed(2)}°`, c.x + 14, c.y - 34, '#3fd36b');
      }
    }
    if (window.CadoraUX && CadoraUX.drawOverlay) {
      CadoraUX.drawOverlay(ctx, { w2s, s2w, cursor, mouse, MAP, W, H, cmd, selection, ents, isVisible, colorOf, S, previewEnts, autoDimIds });
    }
  }

  /* ================================ Dynamic input tooltip ================================ */
  const tip = $('#tooltip');
  let lastTipHtml = '', lastTipW = 0;
  function updateTooltip(heightVal) {
    const r = cmd && cmd.req;
    if (!S.dyn || !r || !mouse.inside || panDrag) { tip.style.display = 'none'; return; }
    let html = S.dynPrompts !== false ? esc(r.prompt) : '';
    if (S.dynDim !== false && r.base && wantsPointReq(r)) {
      if (r.zDir) {
        const hv = heightVal != null ? heightVal : Math.hypot(cursor.x - r.base.x, cursor.y - r.base.y, (cursor.z || 0) - (r.base.z || 0));
        html += ` <span class="dynbox">${len(hv)}</span>`;
      } else {
        const d = G.dist(r.base, cursor), a = G.deg(G.normAng(G.angle(r.base, cursor)));
        if (r.sizes) { const [w, h] = r.sizes(cursor); html += ` <span class="dynbox">${len(w)}</span> × <span class="dynbox">${len(h)}</span>`; }
        else html += ` <span class="dynbox">${len(d)}</span> <span class="dynbox">${a.toFixed(0)}°</span>`;
      }
    } else if (S.dynDim !== false && r.turn && r.turn.now != null) html += ` <span class="dynbox">${r.turn.now.toFixed(0)}°</span>`;
    else if (S.dynDim !== false && r.reach) { const d = View3D.reach(r.reach); if (d) html += ` <span class="dynbox">${len(d)}</span>`; }
    else if (S.dynPointer !== false && wantsPointReq(r) && r.type === 'point') {
      html += ` <span class="dynbox">${len(cursor.x)}</span> <span class="dynbox">${len(cursor.y)}</span>` +
        (window.View3D && View3D.active() ? ` <span class="dynbox">${len(cursor.z || 0)}</span>` : '');
    }
    const typed = $('#cmd').value;
    if (typed && S.dynPrompts !== false) html += ` <span class="dynbox typed">${esc(typed)}</span>`;
    if (!html.trim()) { tip.style.display = 'none'; return; }
    if (html !== lastTipHtml || tip.style.display !== 'block') {
      if (html !== lastTipHtml) { tip.innerHTML = html; lastTipHtml = html; }
      tip.style.display = 'block';
      lastTipW = tip.offsetWidth;
    }
    let x = mouse.sx + 20, y = mouse.sy + 22;
    const tw = lastTipW || tip.offsetWidth;
    if (x + tw > W - 4) x = mouse.sx - tw - 14;
    if (y + 30 > H) y = mouse.sy - 38;
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
  }

  /* ================================ Mouse input ================================ */
  function localXY(ev) { const r = canvas.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; }

  function finishLasso(remove) {
    const poly = win.path.map(([x, y]) => s2w(x, y));
    const first = win.path.find(([x]) => Math.abs(x - win.sx) > 4);
    const crossing = first ? first[0] < win.sx : false;
    const inside = (q) => G.pointInPoly(q, poly);
    const segX = (a, b) => { for (let i = 0; i < poly.length; i++) { const c = poly[i], d = poly[(i + 1) % poly.length]; const r = G.llInt(a, b, c, d); if (r && r.t >= 0 && r.t <= 1 && r.u >= 0 && r.u <= 1) return true; } return false; };
    let n = 0;
    for (const e of ents()) {
      if (!isEditable(e)) continue;
      const pls = e.type === 'hatch' ? e.loops.map((l) => [...l, l[0]]) : Ent.prims(e).flatMap((pr) => Ent.tessAll(pr));
      const pts = pls.flat();
      if (!pts.length) continue;
      let hit;
      if (!crossing) hit = pts.every(inside);
      else hit = pts.some(inside) || pls.some((pl) => pl.some((q, i) => i > 0 && segX(pl[i - 1], q)));
      if (hit) { groupMembers(e.id).forEach((g) => (remove ? selection.delete(g) : selection.add(g))); n++; }
    }
    win = null;
    if (cmd && cmd.req && cmd.req.type === 'select') log(`${n} found, ${selection.size} total`);
    if (selectDone()) return;
    refreshSelectionUI(); render();
  }
  /* a select prompt with { immediate: true } (MATCHPROP) takes each pick or window at once, without Enter */
  function selectDone() {
    if (!(cmd && cmd.req && cmd.req.type === 'select' && cmd.req.immediate && selection.size)) return false;
    const ids = [...selection].filter((id) => byId(id));
    selection.clear(); refreshSelectionUI();
    step(ids);
    return true;
  }
  function finishWindow(sx, sy, remove) {
    const a = s2w(win.sx, win.sy), b = s2w(sx, sy);
    if (cmd && cmd.req && cmd.req.type === 'select') rec(`${sx < win.sx ? 'C' : 'W'} ${f6(a.x)},${f6(a.y)} ${f6(b.x)},${f6(b.y)}`);
    const rect = { x1: Math.min(a.x, b.x), y1: Math.min(a.y, b.y), x2: Math.max(a.x, b.x), y2: Math.max(a.y, b.y) };
    const crossing = sx < win.sx;
    let n = 0;
    for (const e of ents()) {
      if (!isEditable(e)) continue;
      if (crossing ? Ent.crossesRect(e, rect) : Ent.insideRect(e, rect)) {
        if (remove) selection.delete(e.id); else selection.add(e.id);
        n++;
      }
    }
    win = null;
    if (cmd && cmd.req && cmd.req.type === 'select') log(`${n} found, ${selection.size} total`);
    if (selectDone()) return;
    refreshSelectionUI(); render();
  }

  canvas.addEventListener('contextmenu', (ev) => ev.preventDefault());
  // The app's own menu opens under the cursor on button-up, so the browser's menu must be blocked everywhere (text fields keep copy/paste).
  document.addEventListener('contextmenu', (ev) => { if (!ev.target.closest('input, textarea, [contenteditable="true"]')) ev.preventDefault(); });
  canvas.addEventListener('pointerdown', (ev) => {
    const [sx, sy] = localXY(ev);
    mouse.sx = sx; mouse.sy = sy; mouse.inside = true;
    hideMenus();
    if (quickDimState) { closeQuickDimEditor(true); return; }
    if (textEd) { closeTextEditor(true); return; }
    const r = cmd && cmd.req;
    if (ev.button === 1 || (ev.button === 0 && r && r.type === 'pan')) {
      ev.preventDefault();
      syncMap();
      const tgt = curVport() || viewObj();
      if (curVport() && curVport().locked) { log('The viewport display is locked.', 'muted'); return; }
      panDrag = { sx, sy, cx: tgt.cx, cy: tgt.cy, s: MAP.s, tgt, zoom: ev.button === 0 && !!r && !!r.zoom };
      canvas.setPointerCapture(ev.pointerId);
      canvas.style.cursor = panDrag.zoom ? 'ns-resize' : 'grabbing';
      return;
    }
    if (ev.button === 2) {
      if (ev.ctrlKey || ev.shiftKey) { ev.preventDefault(); showSnapOverrideMenu(ev.clientX, ev.clientY); return; }
      if (win) { win = null; render(); return; }
      if ($('#cmd').value.trim() || (r && (r.type === 'select' || r.type === 'entity' || r.type === 'pan'))) { submit($('#cmd').value); return; }
      showContextMenu(ev.clientX, ev.clientY);
      return;
    }
    if (ev.button !== 0) return;
    updateCursor();
    $('#cmd').focus({ preventScroll: true });

    if (wantsPointReq(r)) {
      const p = P(cursor.x, cursor.y);
      if (ptMod && ptMod.type === 'tt') { feedPoint(p); return; }
      if (r.type === 'point') { rec(`${f6(p.x)},${f6(p.y)}`); feedPoint(p); return; }
      if (!r.base) { r.base = p; render(); return; }
      lastPoint = p;
      if (r.type === 'angle') { const v = G.deg(G.normAng(G.angle(r.base, p))); rec(f6(v)); step(v); }
      else { const v = G.dist(r.base, p); rec(f6(v)); step(v); }
      return;
    }
    if (r && (r.type === 'keyword' || r.type === 'string')) return;
    if (r && r.type === 'entity') {
      // TRIM / EXTEND: the second click of a crossing window started on empty space
      if (r.fence && win && win.fence) { const w = win; win = null; render(); step({ rect: [s2w(w.sx, w.sy), s2w(sx, sy)] }); return; }
      const id = pickAt(mouse.raw, false);
      if (id) { rec(`${f6(mouse.raw.x)},${f6(mouse.raw.y)}`); const e = byId(id), q = P(mouse.raw.x, mouse.raw.y); const def = cmd && Commands.defs[cmd.name], own = e && Ent.hasPlane(e) && !Ent.isRaised(e) && !(def && def[0].inPlan && Commands.rises(e)); step({ id, pt: own ? Ent.planeFromPlan(e.plane, q) : q }); }      // on a slanting object: the point of it that is seen there
      // press and drag on empty space draws a fence path; click, move, click draws a crossing window
      else if (r.fence) { win = { sx, sy, shift: false, path: [[sx, sy]], drag: false, fence: true }; canvas.setPointerCapture(ev.pointerId); render(); }
      else log('No object found there.', 'muted');
      return;
    }
    if (win) { finishWindow(sx, sy, ev.shiftKey); return; }
    if (!cmd) {
      if (S.autoDim && window.CadoraUX && CadoraUX.hitInstantDim) {
        const hitDim = CadoraUX.hitInstantDim(sx, sy);
        if (hitDim) {
          ev.preventDefault();
          openQuickDimEditor(hitDim);
          return;
        }
      }
      const g = gripAt(sx, sy);
      if (g) {
        gripDrag = { sx, sy, moved: false };
        canvas.setPointerCapture(ev.pointerId);
        runGen('GRIP', Commands.GRIP(api, g.id, g.index), { silent: true });
        return;
      }
    }
    const hits = pickAllAt(mouse.raw, true);
    if (hits.length > 1 && S.selCycling && !r && window.CadoraUX && CadoraUX.pickCycle(hits, ev.clientX, ev.clientY, ev.shiftKey)) return;
    const id = hits.length ? hits[0].id : null;
    if (id) {
      if (r && r.type === 'select') rec(`${f6(mouse.raw.x)},${f6(mouse.raw.y)}`);
      const grp = groupMembers(id);
      if (ev.shiftKey) grp.forEach((g) => selection.delete(g)); else grp.forEach((g) => selection.add(g));
      if (r && r.type === 'select') log(`1 found, ${selection.size} total`);
      if (selectDone()) return;
      refreshSelectionUI(); render();
      return;
    }
    win = { sx, sy, shift: ev.shiftKey, path: [[sx, sy]], drag: false };
    canvas.setPointerCapture(ev.pointerId);
    render();
  });
  /* a button released outside the window, Alt+Tab or a dialog can swallow pointerup: never stay stuck panning */
  function endPan() { if (!panDrag) return; panDrag = null; canvas.style.cursor = 'none'; render(); }
  function clearHoverState() {
    cursorDirty = false;
    gripDrag = null;
    hoverId = null; hoverGrip = null; snapHit = null; polarHit = null; trackHit = null;
    clearTimeout(acqTimer); acqKey = '';
    tip.style.display = 'none';
    if (window.CadoraUX && CadoraUX.onMove) CadoraUX.onMove(0, 0, null, null);
  }
  canvas.addEventListener('pointercancel', () => { endPan(); if (win && win.drag) win = null; clearHoverState(); render(); });
  canvas.addEventListener('lostpointercapture', endPan);
  window.addEventListener('blur', () => { endPan(); if (win && win.drag) win = null; clearHoverState(); render(); });
  canvas.addEventListener('pointermove', (ev) => {
    const [sx, sy] = localXY(ev);
    mouse.sx = sx; mouse.sy = sy; mouse.inside = true;
    if (panDrag && ev.buttons === 0) endPan();
    if (gripDrag) {
      if (!(ev.buttons & 1)) gripDrag = null;
      else if (Math.hypot(sx - gripDrag.sx, sy - gripDrag.sy) > 6) gripDrag.moved = true;
    }
    if (win && win.drag && !(ev.buttons & 1)) { const w = win; finishWindowOrLasso(w, sx, sy, ev.shiftKey); if (win === w) { win = null; render(); } }
    if (win && (ev.buttons & 1)) {
      const last = win.path[win.path.length - 1];
      if (!last || Math.hypot(sx - last[0], sy - last[1]) >= 3) win.path.push([sx, sy]);
      if (Math.hypot(sx - win.sx, sy - win.sy) > 8) win.drag = true;
    }
    if (panDrag && panDrag.zoom) {      // half the height of the view: twice the size
      const f = 2 ** ((panDrag.sy - sy) / (H / 2)); panDrag.sy = sy; zoomAt(W / 2, H / 2, f);
    } else if (panDrag) {
      panDrag.tgt.cx = panDrag.cx - (sx - panDrag.sx) / panDrag.s;
      panDrag.tgt.cy = panDrag.cy + (sy - panDrag.sy) / panDrag.s;
      if (space.mode === 'model') viewMoving();
      syncMap();
    }
    cursorDirty = true;
    if (panDrag) render(); else renderLight();
  });
  canvas.addEventListener('pointerup', (ev) => {
    const [sx, sy] = localXY(ev);
    if (panDrag) { endPan(); return; }
    if (gripDrag) {
      const gd = gripDrag; gripDrag = null;
      if (gd.moved && cmd && cmd.name === 'GRIP') {
        mouse.sx = sx; mouse.sy = sy; updateCursor();
        const r = cmd && cmd.req;
        if (wantsPointReq(r) && r.type === 'point') { feedPoint(P(cursor.x, cursor.y)); return; }
      }
      return;
    }
    if (win) finishWindowOrLasso(win, sx, sy, ev.shiftKey);
  });
  function finishWindowOrLasso(w, sx, sy, shift) {
    if (w.fence) {
      if (!(cmd && cmd.req && cmd.req.fence)) { win = null; render(); return; }
      if (w.drag && w.path.length > 1) { win = null; render(); step({ fence: w.path.map(([x, y]) => s2w(x, y)) }); }
      return;   // a click without a drag waits for the window's second corner
    }
    if (w.drag && w.path.length > 4) finishLasso(shift || w.shift);
    else if (Math.hypot(sx - w.sx, sy - w.sy) > 6) finishWindow(sx, sy, shift || w.shift);
  }
  canvas.addEventListener('pointerleave', () => { mouse.inside = false; clearHoverState(); renderLight(); });
  canvas.addEventListener('pointerenter', () => { mouse.inside = true; });
  canvas.addEventListener('wheel', (ev) => {
    ev.preventDefault();
    const [sx, sy] = localXY(ev);
    const k = ev.deltaMode === 1 ? 0.05 : 0.0015;
    zoomAt(sx, sy, Math.exp(-ev.deltaY * k * (ev.ctrlKey ? 4 : 1)));
    mouse.sx = sx; mouse.sy = sy; updateCursor();
  }, { passive: false });
  canvas.addEventListener('auxclick', (ev) => { if (ev.button === 1 && ev.detail === 2) zoomCmd.extents(); });

  /* ================================ Context menu ================================ */
  const ctxEl = $('#ctxMenu');
  function fmtMenuLabel(label, ul) {
    const s = String(label || '');
    if (ul == null || ul < 0 || ul >= s.length) return esc(s);
    return esc(s.slice(0, ul)) + '<u>' + esc(s[ul]) + '</u>' + esc(s.slice(ul + 1));
  }
  function showMenu(el, items, x, y, cls) {
    el.classList.toggle('snapmenu', cls === 'snapmenu');
    const renderItems = (list, path) => list.map((it, i) => {
      if (it === '-') return '<div class="msep"></div>';
      const p = path ? `${path}.${i}` : String(i);
      const subHtml = it.sub ? `<span class="sub-arr">▸</span><div class="popmenu msubmenu">${renderItems(it.sub, p)}</div>` : '';
      return `<div class="mitem ${it.disabled ? 'disabled' : ''} ${it.sub ? 'has-sub' : ''}" data-p="${p}">${it.icon ? UI.svg(it.icon) : `<span class="ico${it.checked ? ' mcheck' : ''}">${it.checked ? '✓' : ''}</span>`}<span>${fmtMenuLabel(it.label, it.u)}</span>${it.key ? `<kbd>${it.key}</kbd>` : ''}${subHtml}</div>`;
    }).join('');
    el.innerHTML = renderItems(items, '');
    el.style.display = 'block';
    const r = el.getBoundingClientRect();
    el.style.left = Math.min(x, innerWidth - r.width - 4) + 'px';
    el.style.top = Math.min(y, innerHeight - r.height - 4) + 'px';
    const itemAt = (p) => {
      let cur = items, found = null;
      for (const idx of p.split('.').map(Number)) { found = cur[idx]; cur = found && found.sub; }
      return found;
    };
    el.querySelectorAll('.mitem.has-sub').forEach((row) => {
      const sub = row.querySelector('.msubmenu');
      const placeSub = () => {
        const rr = row.getBoundingClientRect();
        sub.style.display = 'block';
        const sr = sub.getBoundingClientRect();
        const sx = (rr.right + sr.width <= innerWidth - 4) ? rr.right - 2 : Math.max(4, rr.left - sr.width + 2);
        const sy = Math.min(rr.top, innerHeight - sr.height - 4);
        sub.style.left = sx + 'px'; sub.style.top = Math.max(4, sy) + 'px';
      };
      row.onmouseenter = placeSub;
      row.onmouseleave = () => { sub.style.display = ''; };
    });
    el.onclick = (ev) => {
      const m = ev.target.closest('.mitem');
      if (!m || m.classList.contains('disabled')) return;
      const it = itemAt(m.dataset.p);
      if (!it || it.sub) return;
      hideMenus();
      it.fn();
      $('#cmd').focus({ preventScroll: true });
    };
  }
  function hideMenus() { $$('.popmenu').forEach((m) => { m.style.display = 'none'; }); $('#appMenu').classList.remove('open'); $$('#menuBar .mb-item.open').forEach((b) => b.classList.remove('open')); }

  /* ================================ Menu bar ================================
     Classic drop-down menus above the ribbon (MENUBAR turns them on/off). Every entry runs a Cadora
     command; entries whose command is not available in this build are left out. */
  const cmdExists = (c) => { const n = String(c).split(':')[0].toUpperCase(), full = Commands.aliases[n] || n; return !!(IMMEDIATE[n] || IMMEDIATE[full] || Commands.defs[full]); };
  async function closeAllTabs() {
    for (let guard = 0; guard < 500; guard++) {
      if (tabs.length === 1 && isBlankTab()) return;
      const i = tabs.length - 1, t = tabs[i];
      await closeTab(i);
      if (tabs.includes(t)) return;   // the user kept this drawing open (Cancel)
    }
  }
  const MENUS = (() => {
    const c = (label, cmd, key) => ({ label, cmd, key });
    const sub = (label, items) => ({ label, items });
    return [
      ['File', [c('New', 'NEW', 'Ctrl+N'), c('Open...', 'OPEN', 'Ctrl+O'), { label: 'Close', key: 'Ctrl+W', fn: () => closeTab(activeTab) }, { label: 'Close All', fn: () => closeAllTabs() }, '-',
        c('Save', 'SAVE', 'Ctrl+S'), c('Save As...', 'SAVEAS', 'Ctrl+Shift+S'), c('Save as DWG...', 'SAVEDWG'),
        sub('Export', [c('DXF (2000)', 'DXFOUT'), c('DXF R12', 'DXFOUTR12'), c('PDF', 'EXPORTPDF'), c('STEP', 'STEPOUT'), c('IGES', 'IGESOUT'), c('STL', 'STLOUT'), c('OBJ', 'OBJOUT'), c('SVG', 'SVG'), c('PNG', 'PNG')]),
        sub('Import', [c('Import File...', 'IMPORT'), c('PDF to 2D + 3D', 'PDFTO3D'), c('Drawing to 3D', 'DRAWING3D'), c('PDF Import', 'PDFIMPORT'), c('Picture to Drawing (Trace)...', 'TRACEIMAGE'), c('Read Text from Picture (OCR)...', 'OCRTEXT'), c('Picture to 3D with AI...', 'AIDRAWING'), c('STEP', 'STEPIN')]), '-',
        c('Page Setup Manager...', 'PAGESETUP'), c('Plot...', 'PLOT', 'Ctrl+P'), c('Publish...', 'PUBLISH'), c('Sheet Set Manager', 'SHEETSET'), '-',
        sub('Drawing Utilities', [c('Audit', 'AUDIT'), c('Recover...', 'RECOVER'), c('Purge...', 'PURGE'), c('Overkill', 'OVERKILL'), c('Units / Limits', 'LIMITS')])]],
      ['Edit', [c('Undo', 'UNDO', 'Ctrl+Z'), c('Redo', 'REDO', 'Ctrl+Y'), '-', c('Cut', 'CUTCLIP', 'Ctrl+X'), c('Copy', 'COPYCLIP', 'Ctrl+C'), c('Copy with Base Point', 'COPYBASE'), '-',
        c('Paste', 'PASTECLIP', 'Ctrl+V'), c('Paste as Block', 'PASTEBLOCK'), c('Paste to Original Coordinates', 'PASTEORIG'), '-',
        c('Erase', 'ERASE'), c('Select All', 'SELECTALL', 'Ctrl+A'), c('Quick Select...', 'QSELECT'), c('Select Similar', 'SELECTSIMILAR'), '-', c('Find and Replace...', 'FIND')]],
      ['View', [sub('Zoom', [c('Realtime', 'ZOOM:R'), c('Previous', 'ZOOM:P'), c('Window', 'ZOOM:W'), c('Dynamic', 'ZOOM:D'), c('Scale', 'ZOOM:S'), c('Center', 'ZOOM:C'), c('Object', 'ZOOM:O'), '-', c('In', 'ZI'), c('Out', 'ZO'), '-', c('All', 'ZOOM:A'), c('Extents', 'ZE')]), c('Pan', 'PAN'), c('Previous View', 'ZOOM:P'), '-', c('Orbit', '3DORBIT'), c('Named Views...', 'VIEW'),
        sub('3D Views', [c('Top', 'VIEWTOP'), c('Bottom', 'VIEWBOTTOM'), c('Left', 'VIEWLEFT'), c('Right', 'VIEWRIGHT'), c('Front', 'VIEWFRONT'), c('Back', 'VIEWBACK'), '-',
          c('SW Isometric', 'VIEWSWISO'), c('SE Isometric', 'VIEWSEISO'), c('NE Isometric', 'VIEWNEISO'), c('NW Isometric', 'VIEWNWISO'), '-', c('Plan View', 'PLAN')]),
        sub('Views', [c('One View', 'VPORTS:SINGLE'), c('4 Views', 'VPORTS:4'), c('3 Views', 'VPORTS:3'), c('2 Views, Side by Side', 'VPORTS:2V'), c('2 Views, One Above the Other', 'VPORTS:2H')]),
        sub('Visual Styles', [c('2D Wireframe', 'VS_2D'), c('Wireframe', 'VS_WIREFRAME'), c('Hidden', 'VS_HIDDEN'), c('Realistic', 'VS_REALISTIC'), c('Conceptual', 'VS_CONCEPTUAL'),
          c('Shaded', 'VS_SHADED'), c('Shaded with Edges', 'VS_SHADEDEDGES'), c('Shades of Gray', 'VS_GRAY'), c('X-Ray', 'VS_XRAY')]),
        c('Perspective', 'PERSPECTIVE'), c('Render', 'RENDER'), '-',
        sub('Display', [c('UCS Icon', 'UCSICON'), c('Navigation Bar', 'NAVBAR'), c('Auto-minimise Command Line', 'CMDAUTOHIDE'), { label: 'Menu Bar', checked: true, fn: () => setMenuBar(false) }]),
        c('Clean Screen', 'CLEANSCREEN', 'Ctrl+0')]],
      ['Insert', [c('Block...', 'INSERT'), c('Drawing as Block...', 'INSERTFILE'), c('External Reference...', 'XATTACH'), c('Raster Image...', 'IMAGEATTACH'), c('Trace a Picture...', 'TRACEIMAGE'), c('Read Text from Picture (OCR)...', 'OCRTEXT'), c('Read a Picture with AI...', 'AIDRAWING'), c('PDF Underlay...', 'PDFUNDERLAY'), '-',
        c('Layout', 'LAYOUT'), c('Title Block', 'TITLEBLOCK'), c('Table...', 'TABLE'), c('Field...', 'FIELD'), '-', c('Fasteners Library', 'FASTLIB')]],
      ['Format', [c('Layer...', 'LAYER'), c('Layer States Manager...', 'LAYERSTATE'), sub('Layer Tools', [c('Make Object\'s Layer Current', 'LAYMCUR'), c('Layer Match', 'LAYMCH'), c('Layer Isolate', 'LAYISO'), c('Layer Unisolate', 'LAYUNISO'),
          c('Layer Off', 'LAYOFF'), c('Turn All Layers On', 'LAYON'), c('Layer Freeze', 'LAYFRZ'), c('Thaw All Layers', 'LAYTHW'), c('Layer Lock', 'LAYLCK'), c('Layer Unlock', 'LAYULK'), c('Layer Merge', 'LAYMRG'), c('Layer Delete', 'LAYDEL')]), '-',
        c('Color...', 'COLOR'), c('Linetype...', 'LINETYPE'), c('Lineweight...', 'LWEIGHT'), c('Linetype Scale', 'LTSCALE'), c('Scale List...', 'SCALELISTEDIT'), '-',
        c('Text Style...', 'STYLE'), c('Symbols...', 'SYMBOL'), c('Dimension Style...', 'DIMSTYLE'), c('Table Style...', 'TABLESTYLE'), c('Multileader Style...', 'MLEADERSTYLE'), c('Plot Style...', 'PLOTSTYLE'), c('Point Style...', 'PTYPE'), '-',
        c('Drawing Limits', 'LIMITS'), c('Rename...', 'RENAME')]],
      ['Tools', [c('Quick Select...', 'QSELECT'), c('Draw Order', 'DRAWORDER'), sub('Inquiry', [c('Distance', 'DIST'), c('Radius / Angle / Area', 'MEASUREGEOM'), c('Area', 'AREA'), c('Mass Properties', 'MASSPROP'),
          c('List', 'LIST'), c('ID Point', 'ID'), c('Time', 'TIME'), c('Status', 'STATUS'), c('Quick Measure', 'QUICKMEASURE')]), '-',
        c('Load Application...', 'APPLOAD'), c('Run Script...', 'SCRIPT'), c('LISP Editor', 'VLISP'), c('Plugins...', 'PLUGINS'), c('Action Recorder', 'ACTRECORD'), '-',
        c('Data Extraction...', 'DATAEXTRACTION'), c('Count', 'COUNTLIST'), c('Compare Drawings', 'DWGCOMPARE'), c('Check Drawing...', 'DRAWCHECK'), c('Check Standards', 'STDCHECK'), c('Layer Translator', 'LAYERTRANSLATOR'), c('QuickCalc', 'QUICKCALC'), '-',
        c('2D Drawing from 3D Solids', '3DTO2D'), c('Geometrical Tolerances of the Drawing...', 'GDTCLASS'), c('Rebuild 3D from Views...', 'REBUILD'), '-',
        c('AI Assistant', 'ASSISTANT'), '-', c('Drafting Settings...', 'DSETTINGS'), c('Cursor Style', 'CURSORSTYLE'), c('Cursor Colour', 'CURSORCOLOR'), c('System Variables...', 'SYSVDLG'), c('Options...', 'OPTIONS')]],
      ['Draw', [c('Line', 'LINE'), c('Ray', 'RAY'), c('Construction Line', 'XLINE'), c('Multiline', 'MLINE'), '-', c('Polyline', 'PLINE'), c('3D Polyline', 'POLY3D'), c('Polygon', 'POLYGON'), c('Rectangle', 'RECTANG'), c('Helix', 'HELIX'), '-',
        c('Arc', 'ARC'), c('Circle', 'CIRCLE'), c('Donut', 'DONUT'), c('Spline', 'SPLINE'), c('Ellipse', 'ELLIPSE'), '-',
        sub('Block', [c('Make...', 'BLOCK'), c('Write Block...', 'WBLOCK'), c('Define Attributes...', 'ATTDEF'), c('Base', 'BASE')]), c('Table...', 'TABLE'),
        sub('Point', [c('Single Point', 'POINT'), c('Divide', 'DIVIDE'), c('Measure', 'MEASURE')]), '-',
        c('Hatch...', 'HATCH'), c('Gradient...', 'GRADIENT'), c('Boundary...', 'BOUNDARY'), c('Region', 'REGION'), c('Wipeout', 'WIPEOUT'), c('Revision Cloud', 'REVCLOUD'), '-',
        sub('Text', [c('Multiline Text...', 'MTEXT'), c('Single Line Text', 'TEXT')]),
        sub('Modeling', [c('Box', 'BOX'), c('Cylinder', 'CYLINDER'), c('Cone', 'CONE'), c('Sphere', 'SPHERE'), c('Pyramid', 'PYRAMID'), c('Wedge', 'WEDGE'), c('Torus', 'TORUS'), '-',
          c('Extrude', 'EXTRUDE'), c('Revolve', 'REVOLVE'), c('Sweep', 'SWEEP'), c('Loft', 'LOFT'), c('Presspull', 'PRESSPULL'), c('Thread', 'THREAD'), c('Emboss Letters', 'EMBOSS'), c('Engrave Letters', 'ENGRAVE'), '-', c('Section Plane', 'SECTIONPLANE'), c('Flatshot', 'FLATSHOT')])]],
      ['Dimension', [c('Quick Dimension', 'QDIM'), c('Smart Dimension', 'DIM'), '-', c('Linear', 'DIMLINEAR'), c('Aligned', 'DIMALIGNED'), c('Arc Length', 'DIMARC'), c('Ordinate', 'DIMORDINATE'),
        c('Radius', 'DIMRADIUS'), c('Jogged', 'DIMJOGGED'), c('Diameter', 'DIMDIAMETER'), c('Angular', 'DIMANGULAR'), '-', c('Baseline', 'DIMBASELINE'), c('Continue', 'DIMCONTINUE'),
        c('Dimension Space', 'DIMSPACE'), c('Dimension Break', 'DIMBREAK'), c('Multileader', 'MLEADER'), '-', c('Tolerance...', 'TOLERANCE'), c('Center Mark', 'CENTERMARK'), c('Centerline', 'CENTERLINE'),
        c('Inspection', 'DIMINSPECT'), c('Oblique / Edit', 'DIMEDIT'), c('Align Text', 'DIMTEDIT'), '-', c('Dimension Style...', 'DIMSTYLE')]],
      ['Modify', [c('Properties', 'PROPERTIES', 'Ctrl+1'), c('Match Properties', 'MATCHPROP'), c('Change to ByLayer', 'SETBYLAYER'), '-',
        sub('Object', [c('Polyline', 'PEDIT'), c('Spline', 'SPLINEDIT'), c('Hatch...', 'HATCHEDIT'), c('Text', 'TEXTEDIT'), c('Attribute...', 'EATTEDIT'), c('Block Attribute Manager...', 'BATTMAN'), c('Multiline', 'MLEDIT'), c('Array', 'ARRAYEDIT')]),
        c('Block Editor', 'BEDIT'), c('Edit Reference In-Place', 'REFEDIT'), '-',
        c('Erase', 'ERASE'), c('Copy', 'COPY'), c('Mirror', 'MIRROR'), c('Offset', 'OFFSET'), sub('Array', [c('Rectangular Array', 'ARRAYRECT'), c('Path Array', 'ARRAYPATH'), c('Polar Array', 'ARRAYPOLAR')]), '-',
        c('Move', 'MOVE'), c('Rotate', 'ROTATE'), c('Scale', 'SCALE'), c('Stretch', 'STRETCH'), c('Lengthen', 'LENGTHEN'), '-',
        c('Trim', 'TRIM'), c('Extend', 'EXTEND'), c('Break at Point', 'BREAKATPOINT'), c('Break', 'BREAK'), c('Join', 'JOIN'), c('Chamfer', 'CHAMFER'), c('Fillet', 'FILLET'), c('Blend Curves', 'BLEND'), '-',
        sub('3D Operations', [c('3D Move', '3DMOVE'), c('3D Rotate', '3DROTATE'), c('Align', 'ALIGN'), c('3D Mirror', 'MIRROR3D'), c('3D Array', '3DARRAY'), c('3D Scale', 'SCALE3D'), '-',
          c('Slice', 'SLICE'), c('Thicken', 'THICKEN'), c('Interference Checking', 'INTERFERE'), c('Convert to Solid', 'CONVTOSOLID'), c('Convert to Surface', 'CONVTOSURFACE')]),
        sub('Solid Editing', [c('Union', 'UNION'), c('Subtract', 'SUBTRACT'), c('Intersect', 'INTERSECT'), '-', c('Shell', 'SHELL'), c('Fillet Edges', 'FILLETEDGE'), c('Chamfer Edges', 'CHAMFEREDGE'), c('Solid Edit', 'SOLIDEDIT')]),
        c('Explode', 'EXPLODE')]],
      ['Parametric', [c('AutoConstrain', 'AUTOCONSTRAIN'), sub('Geometric Constraints', [c('Coincident', 'GCCOINCIDENT'), c('Collinear', 'GCCOLLINEAR'), c('Concentric', 'GCCONCENTRIC'), c('Fix', 'GCFIX'),
          c('Parallel', 'GCPARALLEL'), c('Perpendicular', 'GCPERPENDICULAR'), c('Horizontal', 'GCHORIZONTAL'), c('Vertical', 'GCVERTICAL'), c('Tangent', 'GCTANGENT'), c('Symmetric', 'GCSYMMETRIC'), c('Equal', 'GCEQUAL')]),
        c('Constraint Bars', 'CONSTRAINTBAR'), '-',
        sub('Dimensional Constraints', [c('Linear', 'DCLINEAR'), c('Horizontal', 'DCHORIZONTAL'), c('Vertical', 'DCVERTICAL'), c('Aligned', 'DCALIGNED'), c('Radius', 'DCRADIUS'), c('Diameter', 'DCDIAMETER'), c('Angular', 'DCANGULAR')]),
        c('Dynamic Dimensions', 'DCDISPLAY'), '-', c('Delete Constraints', 'DELCONSTRAINT'), c('Parameters Manager', 'PARAMETERS')]],
      ['Window', null],   // built when opened: the open drawings
      ['Help', [c('User Guide…', 'USERGUIDE'), c('Help (command list)', 'HELP', 'F1'), c('Assistant', 'ASSISTANT'), c('Activity Insights', 'ACTIVITYINSIGHTS'), c('Start Tab', 'START'), '-', c('About Cadora', 'ABOUT')]],
    ];
  })();
  function windowMenu() {
    stashTab();
    const list = tabs.map((t, i) => ({ label: `${i + 1} ${t.fileName || 'Drawing'}`, checked: i === activeTab, fn: () => { if (window.CadoraUX) CadoraUX.closeStartTab(); userSwitchTab(i); } }));
    return [{ label: 'Close', key: 'Ctrl+W', fn: () => closeTab(activeTab) }, { label: 'Close All', fn: () => closeAllTabs() }, '-',
      { label: 'Next Drawing', key: 'Ctrl+Tab', disabled: tabs.length < 2, fn: () => userSwitchTab((activeTab + 1) % tabs.length) },
      { label: 'Previous Drawing', key: 'Ctrl+Shift+Tab', disabled: tabs.length < 2, fn: () => userSwitchTab((activeTab + tabs.length - 1) % tabs.length) }, '-', ...list];
  }
  function menuItems(list) {
    const out = [];
    for (const it of list) {
      if (it === '-') { if (out.length && out[out.length - 1] !== '-') out.push('-'); continue; }
      if (it.items) { const s2 = menuItems(it.items); if (s2.length) out.push({ label: it.label, sub: s2 }); continue; }
      if (it.cmd && !cmdExists(it.cmd)) continue;
      out.push({ label: it.label, key: it.key, checked: it.checked, disabled: it.disabled, fn: it.fn || (() => runUiCmd(it.cmd)) });
    }
    while (out.length && out[out.length - 1] === '-') out.pop();
    return out;
  }
  const menuBarEl = $('#menuBar'), menuDrop = $('#menuDrop');
  function openMenuBar(btn) {
    const k = +btn.dataset.m, [, list] = MENUS[k];
    hideMenus();
    btn.classList.add('open');
    const r = btn.getBoundingClientRect();
    showMenu(menuDrop, menuItems(list || windowMenu()), r.left, r.bottom);
  }
  if (menuBarEl && menuDrop) {
    menuBarEl.innerHTML = MENUS.map(([name], k) => `<button class="mb-item" data-m="${k}" type="button">${esc(name)}</button>`).join('');
    menuBarEl.addEventListener('pointerdown', (ev) => {
      const b = ev.target.closest('.mb-item'); if (!b) return;
      ev.preventDefault();
      if (b.classList.contains('open')) hideMenus(); else openMenuBar(b);
    });
    menuBarEl.addEventListener('mouseover', (ev) => {   // while a menu is open, moving along the bar switches menus
      const b = ev.target.closest('.mb-item');
      if (b && !b.classList.contains('open') && menuBarEl.querySelector('.mb-item.open')) openMenuBar(b);
    });
    document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && menuBarEl.querySelector('.mb-item.open')) { hideMenus(); ev.stopPropagation(); } }, true);
  }
  function setMenuBar(on) {
    S.menuBar = !!on;
    if (menuBarEl) menuBarEl.hidden = !S.menuBar;
    hideMenus();
    autosave();
  }
  document.addEventListener('pointerdown', (ev) => { if (ev.target !== canvas && ev.target.id !== 'cv3d' && !ev.target.closest('.popmenu, .rb-arrow, .rp-more, #appBtn, #appMenu, .layer-dd, #aciPicker, #cmdRecent, #menuBar')) hideMenus(); });

  function showContextMenu(x, y) {
    const run = (c) => () => startCommand(c);
    let items;
    if (cmd && cmd.req) {
      items = [{ label: 'Enter', fn: () => submit('') }, { label: 'Cancel', key: 'Esc', fn: () => cancelCommand('one') }];
      if (cmd.req.options && cmd.req.options.length) {
        items.push('-');
        cmd.req.options.forEach((o) => items.push({ label: o, fn: () => { log(`${promptText()}: ${o}`, 'muted'); step({ option: o }); } }));
      }
      items.push('-', { label: 'Toggle Ortho', icon: 'ortho', key: 'F8', fn: () => toggle('ortho') },
        { label: 'Toggle Object Snap', icon: 'osnap', key: 'F3', fn: () => toggle('osnap') }, { label: 'Zoom Extents', icon: 'zoomext', fn: run('ZE') });
    } else if (selection.size) {
      const one = selection.size === 1 ? byId([...selection][0]) : null;
      const def = one && one.type === 'insert' && !one.arr && doc.blocks[one.name];
      const editable = def && !def.xref && (!one.name.startsWith('*') || isUserAnon(one.name));
      items = [
        lastCmd ? { label: `Repeat ${lastCmd.split(':')[0]}`, fn: () => startCommand(lastCmd) } : null,
        editable ? { label: 'Block Editor', icon: 'bedit', fn: () => editBlock(one.name) } : null,
        editable ? { label: 'Edit Reference In-Place', icon: 'bedit', fn: run('REFEDIT') } : null,
        def && def.ents.some((k) => k.type === 'attdef') ? { label: 'Edit Attributes…', fn: () => editAttributes(one.id) } : null,
        { label: 'Cut', icon: 'cut', key: 'Ctrl+X', fn: run('CUTCLIP') }, { label: 'Copy', icon: 'copyclip', key: 'Ctrl+C', fn: run('COPYCLIP') },
        { label: 'Paste', icon: 'paste', key: 'Ctrl+V', fn: run('PASTECLIP'), disabled: !clipboard.length }, '-',
        { label: 'Erase', icon: 'erase', key: 'Del', fn: run('ERASE') }, { label: 'Move', icon: 'move', fn: run('MOVE') },
        { label: 'Copy Selection', icon: 'copy', fn: run('COPY') }, { label: 'Scale', icon: 'scale', fn: run('SCALE') },
        { label: 'Rotate', icon: 'rotate', fn: run('ROTATE') }, { label: 'Mirror', icon: 'mirror', fn: run('MIRROR') }, '-',
        { label: 'Mass Properties', icon: 'm3mass', fn: run('MASSPROP'), disabled: ![...selection].map(byId).some((e) => e && e.type === 'solid') },
        { label: 'Deselect All', fn: () => { selection.clear(); refreshSelectionUI(); render(); } },
        { label: 'Properties', icon: 'props', key: 'Ctrl+1', fn: () => togglePalette('#palProps', true) },
      ].filter(Boolean);
    } else {
      items = [
        lastCmd ? { label: `Repeat ${lastCmd.split(':')[0]}`, fn: () => startCommand(lastCmd) } : null,
        recentCmds.length ? { label: 'Recent Input: ' + recentCmds.slice(0, 3).join(', '), disabled: true, fn: () => {} } : null,
        '-',
        { label: 'Undo', icon: 'undo', key: 'Ctrl+Z', fn: undo, disabled: !undoStack.length },
        { label: 'Redo', icon: 'redo', key: 'Ctrl+Y', fn: redo, disabled: !redoStack.length }, '-',
        { label: 'Paste', icon: 'paste', key: 'Ctrl+V', fn: run('PASTECLIP'), disabled: !clipboard.length },
        { label: 'Pan', icon: 'pan', fn: run('PAN') }, { label: 'Zoom Extents', icon: 'zoomext', fn: run('ZE') },
        { label: 'Zoom Window', icon: 'zoomwin', fn: run('ZOOM:W') }, { label: 'Zoom Previous', icon: 'zoomprev', fn: run('ZOOM:P') }, '-',
        { label: 'Select All', icon: 'selectall', key: 'Ctrl+A', fn: selectAll },
        { label: 'Drafting Settings…', icon: 'gear', fn: () => togglePalette('#dlgSettings', true) },
        { label: 'Properties', icon: 'props', key: 'Ctrl+1', fn: () => togglePalette('#palProps', true) },
      ].filter(Boolean);
      if (items[0] === '-') items.shift();
    }
    showMenu(ctxEl, items, x, y);
  }
  function showSnapOverrideMenu(x, y) {
    const pickMod = (fn) => () => { fn(); updateCursor(); render(); };
    const snapItem = (label, u, mode, icon) => ({
      label, u, icon,
      fn: pickMod(() => { oneShot = mode; log(`(snap override: ${label})`, 'muted'); }),
    });
    const filterItem = (axes) => ({
      label: '.' + axes,
      fn: pickMod(() => { ptMod = { type: 'filter', axes, got: null }; log(`of (.${axes}):`, 'muted'); }),
    });
    const items = [
      { label: 'Temporary track point', u: 10, icon: 'snap_tt', fn: pickMod(() => { ptMod = { type: 'tt' }; log('Specify temporary OTRACK point:', 'muted'); }) },
      { label: 'From', u: 0, icon: 'snap_from', fn: pickMod(() => { ptMod = { type: 'from' }; log('Base point:', 'muted'); }) },
      { label: 'Mid Between 2 Points', u: 4, fn: pickMod(() => { ptMod = { type: 'm2p', pts: [] }; log('First point of mid:', 'muted'); }) },
      { label: 'Point Filters', u: 6, sub: ['X', 'Y', 'Z', 'XY', 'XZ', 'YZ'].map(filterItem) },
      '-',
      snapItem('Endpoint', 0, 'end', 'snap_end'),
      snapItem('Midpoint', 0, 'mid', 'snap_mid'),
      snapItem('Intersection', 0, 'int', 'snap_int'),
      snapItem('Apparent Intersect', 0, 'appint', 'snap_appint'),
      snapItem('Extension', 1, 'ext', 'snap_ext'),
      '-',
      snapItem('Center', 0, 'cen', 'snap_cen'),
      snapItem('Geometric Center', 0, 'gcen', 'snap_gcen'),
      snapItem('Quadrant', 0, 'quad', 'snap_quad'),
      snapItem('Tangent', 3, 'tan', 'snap_tan'),
      '-',
      snapItem('Perpendicular', 0, 'per', 'snap_per'),
      snapItem('Parallel', 4, 'par', 'snap_par'),
      snapItem('Node', 0, 'node', 'snap_nod'),
      snapItem('Insert', 2, 'ins', 'snap_ins'),
      snapItem('Nearest', 3, 'nea', 'snap_nea'),
      { label: 'None', u: 2, icon: 'snap_none', fn: pickMod(() => { oneShot = 'none'; log('(snap override: None)', 'muted'); }) },
      '-',
      { label: 'Osnap Settings...', u: 0, icon: 'snap_set', fn: () => togglePalette('#dlgSettings', true) },
    ];
    showMenu(ctxEl, items, x, y, 'snapmenu');
  }

  /* ================================ Keyboard & command line ================================ */
  const cmdInput = $('#cmd');
  function toggle(k) {
    S[k] = !S[k];
    const names = { grid: 'Grid', snap: 'Snap', ortho: 'Ortho', osnap: 'Osnap', polar: 'Polar', lwt: 'Lineweight display', dyn: 'Dynamic input', otrack: 'Object snap tracking', autoDim: 'Auto editable dimensions' };
    if (names[k]) log(`<${names[k]} ${S[k] ? 'on' : 'off'}>`, 'muted');
    if (k === 'autoDim' && !S.autoDim) { closeQuickDimEditor(false); autoDimIds.clear(); }
    if (k === 'autoDim') updateProps();
    if (k === 'ortho' && S.ortho) S.polar = false;
    if (k === 'polar' && S.polar) S.ortho = false;
    syncStatus(); autosave(); updateCursor(); render();
  }
  function selectAll() {
    ents().filter(isEditable).forEach((e) => selection.add(e.id));
    refreshSelectionUI(); render();
  }

  /* --- autocomplete --- */
  const acEl = $('#acList');
  let acItems = [], acIdx = -1;
  let acCache = null, acCacheKey = '';
  function getACSource() {
    const key = Object.keys(Commands.defs).length + ':' + Object.keys(Commands.aliases).length + ':' + (Commands.aliases.REV || '');
    if (acCache && acCacheKey === key) return acCache;
    const rev = {};
    for (const [a, n] of Object.entries(Commands.aliases)) (rev[n] = rev[n] || []).push(a);
    const list = Object.entries(Commands.defs).map(([n, [, d]]) => ({ name: n, aliases: rev[n] || [], desc: d }));
    for (const [n, [, d]] of Object.entries(IMMEDIATE)) if (!list.some((x) => x.aliases.includes(n)) && n.length > 2 && !n.startsWith('AI_')) list.push({ name: n, aliases: [], desc: d });
    acCache = list;
    acCacheKey = key;
    return list;
  }
  function updateAC() {
    const t = cmdInput.value.trim().toUpperCase();
    if (cmd || !t || /[^A-Z_?]/.test(t)) { hideAC(); return; }
    const score = (it) => {
      if (it.name === t || it.aliases.includes(t)) return 0;
      if (it.aliases.some((a) => a.startsWith(t))) return 1;
      if (it.name.startsWith(t)) return 2;
      if (it.name.includes(t)) return 3;
      return 9;
    };
    acItems = getACSource().map((it) => ({ it, s: score(it) })).filter((x) => x.s < 9).sort((a, b) => a.s - b.s || a.it.name.localeCompare(b.it.name)).slice(0, 9).map((x) => x.it);
    if (!acItems.length) { hideAC(); return; }
    acIdx = 0;
    renderAC();
  }
  function renderAC() {
    acEl.innerHTML = acItems.map((it, i) => `<div class="ac ${i === acIdx ? 'on' : ''}" data-i="${i}"><b>${it.name}</b>${it.aliases.length ? ` <span class="al">(${it.aliases.slice(0, 3).join(', ')})</span>` : ''}<span class="ad">${esc(it.desc)}</span></div>`).join('');
    acEl.style.display = 'block';
  }
  function hideAC() { acEl.style.display = 'none'; acItems = []; acIdx = -1; }
  acEl.addEventListener('pointerdown', (ev) => {
    const d = ev.target.closest('.ac'); if (!d) return;
    ev.preventDefault();
    const it = acItems[+d.dataset.i]; hideAC(); cmdInput.value = ''; startCommand(it.name);
  });

  cmdInput.addEventListener('keydown', (ev) => {
    const r = cmd && cmd.req;
    if (ev.key === 'Enter' || (ev.key === ' ' && !(r && r.type === 'string'))) {
      ev.preventDefault();
      const v = cmdInput.value.trim();
      if (!cmd && v && acItems.length && !isKnownCommand(v)) { const it = acItems[Math.max(0, acIdx)]; hideAC(); cmdInput.value = ''; startCommand(it.name); return; }
      submit(cmdInput.value); return;
    }
    if ((ev.key === 'ArrowDown' || ev.key === 'ArrowUp') && acItems.length) {
      ev.preventDefault();
      acIdx = (acIdx + (ev.key === 'ArrowDown' ? 1 : -1) + acItems.length) % acItems.length;
      renderAC(); return;
    }
    if (ev.key === 'ArrowUp' && !cmd && recentCmds.length && !cmdInput.value) { ev.preventDefault(); cmdInput.value = recentCmds[0]; }
    if (ev.key === 'Tab' && cmd && cmd.req && cmd.req.tabNext && isNum(cmdInput.value.trim())) { ev.preventDefault(); const v = cmdInput.value; cmdInput.value = ''; hideAC(); submit(v); return; }      // length, Tab, width
    if (ev.key === 'Tab' && acItems.length) { ev.preventDefault(); cmdInput.value = acItems[Math.max(0, acIdx)].name; hideAC(); }
  });
  cmdInput.addEventListener('input', () => { updateAC(); updateTooltip(); if (!S.cmdLine) { S.cmdLine = true; syncStatus(); } syncCmdMini(); });

  /* F5 and Ctrl+R (with Shift too) would load the page again and close every drawing: never, wherever the cursor is */
  window.addEventListener('keydown', (ev) => { if (ev.key === 'F5' || ((ev.ctrlKey || ev.metaKey) && !ev.altKey && (ev.code === 'KeyR' || /^r$/i.test(ev.key)))) ev.preventDefault(); }, true);
  document.addEventListener('keydown', (ev) => {
    const t = ev.target;
    const inField = (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA') && t !== cmdInput;
    const fkeys = { F3: 'osnap', F7: 'grid', F8: 'ortho', F9: 'snap', F10: 'polar', F11: 'otrack', F12: 'dyn' };
    if (fkeys[ev.key]) { ev.preventDefault(); toggle(fkeys[ev.key]); return; }
    if (ev.key === 'F1') { ev.preventDefault(); showHelp(); return; }
    if (ev.key === 'F2') { ev.preventDefault(); showHistory(); return; }
    if (ev.key === 'F5') { ev.preventDefault(); render(); log('Display refreshed.', 'muted'); return; }
    if (ev.key === 'Escape') {
      ev.preventDefault();
      hideMenus(); hideAC();
      if (propLiveSnap) { restore(propLiveSnap); propLiveSnap = null; refreshAll(); if (inField) t.blur(); return; }
      if (editHatchId != null && !$('#palHatch').hidden) { finishHatchEditor(false); return; }
      if (inField) { t.blur(); return; }
      cmdInput.value = ''; ahead.length = 0;
      if (cmd) cancelCommand('one');
      else if (win) { win = null; render(); }
      else if (selection.size) { selection.clear(); refreshSelectionUI(); render(); }
      else if (autoDimIds.size) { autoDimIds.clear(); render(); }
      return;
    }
    const mod = ev.ctrlKey || ev.metaKey;
    if (inField && mod && !ev.altKey && /^[sopf]$/i.test(ev.key) && !t.closest('.askbox-wrap')) t.blur();      // what was typed counts first
    else if (inField) return;
    if (mod) {
      const k = ev.key.toLowerCase();
      const map = {
        z: () => (ev.shiftKey ? redo() : undo()), y: redo, s: () => (ev.shiftKey ? saveAsDialog() : quickSave()), o: () => startCommand('OPEN'), f: () => startCommand('FIND'),
        n: newDrawing, p: plot, 1: () => togglePalette('#palProps'), 9: () => toggle('cmdLine'), 0: () => $('#app').classList.toggle('clean'),
        a: selectAll, c: () => startCommand('COPYCLIP'), x: () => startCommand('CUTCLIP'), v: () => startCommand('PASTECLIP'),
        tab: () => userSwitchTab((activeTab + (ev.shiftKey ? tabs.length - 1 : 1)) % tabs.length), w: () => closeTab(activeTab),
        ...(ev.shiftKey ? {} : { r: () => { render(); log('Display refreshed.', 'muted'); } }),
      };
      if (map[k] && !(t === cmdInput && cmdInput.value && 'cxva'.includes(k))) { ev.preventDefault(); map[k](); }
      return;
    }
    if (ev.key === 'Delete' && !cmd && selection.size && !cmdInput.value) { ev.preventDefault(); startCommand('ERASE'); return; }
    if (t !== cmdInput && ev.key.length === 1 && !ev.altKey) { $('#cmdWrap').classList.remove('mini'); cmdInput.focus({ preventScroll: true }); }
    if (t !== cmdInput && (ev.key === 'Enter' || ev.key === ' ') && t.tagName !== 'BUTTON') { ev.preventDefault(); submit(cmdInput.value); }
  });

  /* ================================ Palettes ================================ */
  function togglePalette(sel, show) {
    const el = $(sel);
    const vis = show !== undefined ? show : el.hidden;
    el.hidden = !vis;
    if (vis) { el.style.zIndex = nextZ(); if (sel === '#palLayers') refreshLayers(); if (sel === '#palProps') updateProps(); if (sel === '#dlgSettings') loadSettingsDialog(); }
  }
  let zTop = 30;
  /* next z-index above every open dialog / palette (also those moved by js/dialog-drag.js) */
  const nextZ = () => { for (const b of document.querySelectorAll('.palette, .askbox, .about-box, #massReport')) zTop = Math.max(zTop, parseInt(b.style.zIndex, 10) || 0); return ++zTop; };
  $$('.palette').forEach((p) => {
    // dragging by the title bar: js/dialog-drag.js (all dialogs and palettes)
    p.addEventListener('pointerdown', () => { p.style.zIndex = nextZ(); });
    p.querySelector('.pal-close').onclick = () => { p.hidden = true; cmdInput.focus(); };
  });

  /* ---------- Properties palette ---------- */
  const colorOptions = (val, withByLayer) => {
    const optClr = (hex) => (hex && hex.toLowerCase() === '#ffffff' ? '#111111' : hex);
    let h = withByLayer ? `<option value="" ${val == null ? 'selected' : ''}>■ ByLayer</option>` : '';
    h += Object.keys(ACI_NAMES).map((k) => `<option value="${k}" ${+val === +k ? 'selected' : ''} style="color:${optClr(ACI[k])}">■ ${ACI_NAMES[k]}</option>`).join('');
    if (val != null && val !== '' && !ACI_NAMES[val] && ACI[val]) h += `<option value="${val}" selected style="color:${optClr(ACI[val])}">■ Color ${val}</option>`;
    h += '<option value="more">Select Colors…</option>';
    return h;
  };
  const ltOptions = (val, withByLayer) =>
    (withByLayer ? `<option value="" ${!val ? 'selected' : ''}>ByLayer</option>` : '') +
    Object.keys(LINETYPES).map((k) => `<option value="${k}" ${val === k ? 'selected' : ''}>${ltName(k)}</option>`).join('');
  const lwOptions = (val, withByLayer) =>
    (withByLayer ? `<option value="" ${val == null ? 'selected' : ''}>ByLayer</option>` : '') +
    LINEWEIGHTS.map((w) => `<option value="${w}" ${val != null && Math.abs(val - w) < 1e-9 ? 'selected' : ''}>${w.toFixed(2)} mm</option>`).join('');

  const ARROW_OPTS = [
    { v: 'closed', l: 'Closed filled' },
    { v: 'open', l: 'Open' },
    { v: 'oblique', l: 'Architectural tick' },
    { v: 'dot', l: 'Dot' },
    { v: 'none', l: 'None' },
  ];
  const ALIGN_OPTS = [{ v: 'left', l: 'Left' }, { v: 'center', l: 'Center' }, { v: 'right', l: 'Right' }];
  const TAD_OPTS = [{ v: 'above', l: 'Above' }, { v: 'centered', l: 'Centered' }];
  const PREC_OPTS = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ v: String(n), l: (0).toFixed(n) }));
  const textStyleOpts = () => Object.keys(doc.textStyles || DEFAULT_TEXT_STYLES());
  const dimStyleOpts = () => Object.keys(doc.dimStyles || DEFAULT_DIM_STYLES());
  const dimBase = (e) => {
    const all = doc.dimStyles || DEFAULT_DIM_STYLES();
    return all[e.dimstyle] || all.Standard || DEFAULT_DIM_STYLES().Standard;
  };
  const dimKindKey = (e) => (e.kind === 'rad' || e.kind === 'dia' ? 'radial' : e.kind || 'linear');
  const dimKindLabel = (e) => ({ rad: 'Radius', dia: 'Diameter', ang: 'Angular', ord: 'Ordinate', arcl: 'Arc Length' }[e.kind] || (e.rot == null ? 'Aligned' : 'Linear'));

  /* Mass properties for the Properties palette, using the same numbers as MASSPROP. */
  const densityOf = () => S.density || 7.85e-3;   // g/mm³ (steel)
  const massText = (V) => Units.mass(Units.grams(V, densityOf()));      // of a volume in drawing units
  const massCache = new WeakMap();
  function solidMass(e) {
    if (!e || !e.mesh || !window.Solid3D) return null;
    if (massCache.has(e)) return massCache.get(e);
    let mp = null;
    try {
      mp = CSG3.massProps(Solid3D.world(e));
      if (window.Kernel && Kernel.ok() && Kernel.hasBrep(e)) {
        try {
          const ex = Kernel.massProps(Kernel.shapeOf(e));
          if (ex && ex.volume > 0) { mp.volume = ex.volume; mp.area = ex.area; mp.centroid = ex.centroid; }
        } catch (err) { /* keep the mesh result */ }
      }
    } catch (err) { mp = null; }
    if (mp) massCache.set(e, mp);
    return mp;
  }

  const TYPE_NAMES = {
    solid: '3D Solid', helix: 'Helix', spline: 'Spline', attdef: 'Attribute Definition',
    table: 'Table', image: 'Raster Image', vport: 'Viewport', line: 'Line', circle: 'Circle',
    arc: 'Arc', pline: 'Polyline', text: 'Text', mtext: 'MText', leader: 'Leader',
    dim: 'Dimension', ellipse: 'Ellipse', hatch: 'Hatch', insert: 'Block Reference',
    point: 'Point', xline: 'Construction Line', ray: 'Ray', region: 'Region', wipeout: 'Wipeout',
    gdtol: 'Geometric Tolerance', datum: 'Datum Feature Symbol',
  };

  /* AutoCAD-style categorized property definitions per entity type.
     Each entry: { sec, rows: [...] } or (ents) => [...]. */
  const numF = (k, label, min, positive) => ({
    k, label, kind: 'num',
    get: (e) => (e[k] == null ? 0 : e[k]),
    set: (t, v) => { if (positive && v <= 0) return false; if (min != null && v < min) return false; t[k] = v; },
  });
  const degF = (k, label) => ({
    k, label, kind: 'deg',
    get: (e) => G.deg(G.normAng(e[k] || 0)),
    set: (t, v) => { t[k] = G.rad(v); },
  });
  const strF = (k, label, multi) => ({
    k, label, kind: multi ? 'mstr' : 'str',
    get: (e) => (e[k] == null ? '' : String(e[k])),
    set: (t, v) => { t[k] = v; },
  });
  const boolF = (k, label) => ({
    k, label, kind: 'bool',
    get: (e) => (e[k] ? '1' : '0'),
    set: (t, v) => { t[k] = v === '1'; },
  });
  const enumF = (k, label, opts, fallback = '') => ({
    k, label, kind: 'enum', opts,
    get: (e) => (e[k] == null ? fallback : String(e[k])),
    set: (t, v) => { t[k] = v; },
  });
  const roF = (label, fn) => ({ label, kind: 'ro', get: fn });
  const lookRows = [['bold', 'Bold'], ['italic', 'Italic'], ['underline', 'Underline'], ['overline', 'Overline'], ['strike', 'Strikethrough']].map(([k, label]) => ({      // of all letters of a text
    k, label, kind: 'bool', get: (e) => (TextFmt.state(e, k) ? '1' : '0'), set: (t, v) => TextFmt.apply(t, k, v === '1') }));

  /* A feature control frame read from AutoCAD keeps its cells per row (e.rows, empty cells kept).
     The editor shows one row per line, cells separated by " | ", empty cells left out. */
  const tolRowsText = (e) => (e.rows || []).map((r) => (r || []).filter((c) => String(c || '').trim()).join(' | ')).join('\n');
  function tolRowsFrom(old, text) {
    const lines = String(text || '').replace(/\r/g, '').split('\n').map((l) => l.trim()).filter(Boolean);
    return lines.map((line, i) => {
      const cells = line.split('|').map((c) => c.trim()).filter(Boolean);
      const prev = old[i] || [];
      const slots = prev.map((c, k) => (String(c || '').trim() ? k : -1)).filter((k) => k >= 0);
      if (slots.length === cells.length) { const r = prev.map(() => ''); slots.forEach((k, n) => { r[k] = cells[n]; }); return r; }
      const start = slots.length ? slots[0] : 0;
      return [...Array(start).fill(''), ...cells];
    });
  }
  /* the text a dimension shows without an override (Ø50.00 ±0.00), as plain characters */
  const dimDefaultText = (e) => Ent.ctrlCodes(Ent.dimLabel({ ...e, text: '' })).replace(/\\[A-Za-z][^;\\]*;|[{}]/g, '');
  /* an override shown with the measurement written out; back again: unchanged = no override,
     text around the measurement keeps it as <> */
  const dimTextShown = (e) => { const d = dimDefaultText(e); return e.text ? Ent.ctrlCodes(e.text).replace('<>', d) : d; };
  const dimTextStored = (e, v) => {
    const d = dimDefaultText(e), t = String(v == null ? '' : v).trim();
    if (!t || t === '<>' || t === d) return '';
    return d && t.includes(d) ? t.replace(d, '<>') : t;
  };
  /* A text override typed in AutoCAD as "11.91±0.25" (measurement and tolerance written out) hides the
     dimension's own tolerance. When the tolerance is changed in Properties, that typed tolerance goes
     and the measurement becomes live again (<>), so the new tolerance shows. Other text is kept. */
  function dropTypedTolerance(t) {
    if (!t || t.type !== 'dim' || !t.text) return;
    const bare = Ent.ctrlCodes(Ent.dimLabel({ ...t, text: '', tolMode: '' })).replace(/\\[A-Za-z][^;\\]*;|[{}]/g, '');
    const txt = Ent.ctrlCodes(String(t.text));
    const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const num = '\\d+(?:[.,]\\d+)?';
    const tol = `(?:\\s*(?:\\{[^{}]*?)?(?:±\\s*${num}|\\+\\s*${num}\\s*/?\\s*-\\s*${num}|\\\\S[^;]*;)\\}?)?`;
    let out = null;
    const withMeas = new RegExp(`(?:<>|${esc(bare)})${tol}`);
    if (bare && withMeas.test(txt)) out = txt.replace(withMeas, '<>');
    if (out == null) return;
    out = out.trim();
    t.text = out === '<>' ? '' : out;
  }
  function dimSections(entsList) {
    const dmKinds = new Set(entsList.map(dimKindKey));
    const singleKind = dmKinds.size === 1 ? [...dmKinds][0] : null;
    const U = window.WebCADUpdates;
    const driveOn = !!(S.dimDrive || S.autoDim);
    const canDrive = driveOn && (singleKind === 'linear' || singleKind === 'radial' || singleKind === 'arcl') && U && U.driveDimChange;
    const measRow = canDrive
      ? {
        k: 'meas', label: 'Measurement', kind: 'num',
        get: (e) => Ent.dimValue(e),
        set: (t, v) => (v > 1e-6 && U.driveDimChange(ents(), t, v) ? undefined : false),
      }
      : roF('Measurement', (e) => (e.kind === 'ang' ? fmt(Ent.dimValue(e)) + '°' : len(Ent.dimValue(e))));
    const dimRadF = () => ({
      k: 'r', label: 'Radius', kind: 'num',
      get: (e) => e.r,
      set: (t, v) => {
        if (v <= 0) return false;
        if (driveOn && U && U.driveDimChange) return U.driveDimChange(ents(), t, v, { rawRadius: true }) ? undefined : false;
        t.r = v;
      },
    });
    const geom = [measRow];
    if (singleKind === 'linear') {
      geom.push(
        numF('x1', 'Def point 1 X'), numF('y1', 'Def point 1 Y'),
        numF('x2', 'Def point 2 X'), numF('y2', 'Def point 2 Y'),
        numF('ox', 'Dim line X'), numF('oy', 'Dim line Y'),
        { k: 'rot', label: 'Dim line rotation', kind: 'deg', get: (e) => G.deg(G.normAng(Ent.dimGeom(e).rot)), set: (t, v) => { t.rot = G.rad(v); } }
      );
    } else if (singleKind === 'radial') {
      geom.push(numF('x1', 'Center X'), numF('y1', 'Center Y'), dimRadF(), numF('ox', 'Leader pt X'), numF('oy', 'Leader pt Y'));
    } else if (singleKind === 'ang') {
      geom.push(numF('vx', 'Vertex X'), numF('vy', 'Vertex Y'), numF('x1', 'Point 1 X'), numF('y1', 'Point 1 Y'), numF('x2', 'Point 2 X'), numF('y2', 'Point 2 Y'), numF('ox', 'Arc pos X'), numF('oy', 'Arc pos Y'));
    } else if (singleKind === 'ord') {
      geom.push(enumF('axis', 'Axis', [{ v: 'x', l: 'X ordinate' }, { v: 'y', l: 'Y ordinate' }], 'x'), numF('x1', 'Feature X'), numF('y1', 'Feature Y'), numF('ox', 'Leader end X'), numF('oy', 'Leader end Y'), numF('bx', 'Datum X'), numF('by', 'Datum Y'));
    } else if (singleKind === 'arcl') {
      geom.push(numF('cx', 'Center X'), numF('cy', 'Center Y'), dimRadF(), numF('ox', 'Arc pos X'), numF('oy', 'Arc pos Y'));
    }
    return [
      {
        sec: 'Misc',
        rows: [
          enumF('dimstyle', 'Dim style', dimStyleOpts, 'Standard'),
          boolF('anno', 'Annotative'),
          roF('Dim type', dimKindLabel),
        ],
      },
      {
        sec: 'Lines & Arrows',
        rows: [
          { k: 'arrow', label: 'Arrowhead', kind: 'enum', opts: ARROW_OPTS, get: (e) => e.arrow || dimBase(e).arrow || 'closed', set: (t, v) => { t.arrow = v; } },
          { k: 'asz', label: 'Arrow size', kind: 'num', get: (e) => (e.asz != null ? e.asz : dimBase(e).asz), set: (t, v) => { if (v <= 0) return false; t.asz = v; } },
          { k: 'exe', label: 'Ext line ext', kind: 'num', get: (e) => (e.exe != null ? e.exe : dimBase(e).exe), set: (t, v) => { if (v < 0) return false; t.exe = v; } },
          { k: 'exo', label: 'Ext line offset', kind: 'num', get: (e) => (e.exo != null ? e.exo : dimBase(e).exo), set: (t, v) => { if (v < 0) return false; t.exo = v; } },
        ],
      },
      {
        sec: 'Text',
        rows: [
          { k: 'tstyle', label: 'Text style', kind: 'enum', opts: textStyleOpts, get: (e) => e.tstyle || dimBase(e).tstyle || 'Standard', set: (t, v) => { t.tstyle = v; } },
          { k: 'tad', label: 'Text pos vert', kind: 'enum', opts: TAD_OPTS, get: (e) => e.tad || dimBase(e).tad || 'above', set: (t, v) => { t.tad = v; } },
          { k: 'h', label: 'Text height', kind: 'num', get: (e) => (e.h != null ? e.h : dimBase(e).txt), set: (t, v) => { if (v <= 0) return false; t.h = v; } },
          { ...strF('text', 'Text override'), ph: dimDefaultText, shown: dimTextShown, tip: 'The dimension text. Edit it to override; text around the measured value is kept with the measurement (shown as <>). Clear it to go back to the measured value.' },
          ...lookRows,
          { k: 'prefix', label: 'Text prefix', kind: 'str', get: (e) => (e.prefix != null ? e.prefix : (dimBase(e).prefix || '')), set: (t, v) => { t.prefix = v; } },
          { k: 'suffix', label: 'Text suffix', kind: 'str', get: (e) => (e.suffix != null ? e.suffix : (dimBase(e).suffix || '')), set: (t, v) => { t.suffix = v; } },
        ],
      },
      {
        sec: 'Fit',
        rows: [
          { k: 'scale', label: 'Dim scale overall', kind: 'num', get: (e) => (e.scale != null ? e.scale : (dimBase(e).scale || 1)), set: (t, v) => { if (v <= 0) return false; t.scale = v; } },
        ],
      },
      {
        sec: 'Primary Units',
        rows: [
          { k: 'dec', label: 'Precision', kind: 'enum', opts: PREC_OPTS, get: (e) => String(e.dec != null ? e.dec : (dimBase(e).dec == null ? S.precision : dimBase(e).dec)), set: (t, v) => { t.dec = Math.max(0, Math.min(8, parseInt(v, 10) || 0)); } },
          { k: 'lfac', label: 'Dim scale linear', kind: 'num', get: (e) => (e.lfac != null ? e.lfac : (dimBase(e).lfac || 1)), set: (t, v) => { if (v <= 0) return false; t.lfac = v; } },
        ],
      },
      {
        sec: 'Tolerance',
        rows: [
          { k: 'tolMode', label: 'Tolerance type', kind: 'enum', opts: [{ v: '', l: 'None' }, { v: 'symmetric', l: 'Symmetric (±)' }, { v: 'deviation', l: 'Deviation (+upper/-lower)' }, { v: 'limits', l: 'Limits (max/min)' }, { v: 'basic', l: 'Basic (parenthesised)' }], get: (e) => (e.tolMode != null ? e.tolMode : (dimBase(e).tolMode || '')), set: (t, v) => { t.tolMode = v; dropTypedTolerance(t); } },
          { k: 'tolUpper', label: 'Upper tolerance', kind: 'num', get: (e) => (e.tolUpper != null ? e.tolUpper : (dimBase(e).tolUpper || 0)), set: (t, v) => { if (v < 0) return false; t.tolUpper = v; dropTypedTolerance(t); } },
          { k: 'tolLower', label: 'Lower tolerance', kind: 'num', get: (e) => (e.tolLower != null ? e.tolLower : (dimBase(e).tolLower || 0)), set: (t, v) => { if (v < 0) return false; t.tolLower = v; dropTypedTolerance(t); } },
          { k: 'tolJust', label: 'Vertical position', kind: 'enum', opts: [{ v: 'top', l: 'Top' }, { v: 'middle', l: 'Middle' }, { v: 'bottom', l: 'Bottom' }], get: (e) => (e.tolJust || dimBase(e).tolJust || 'middle'), set: (t, v) => { t.tolJust = v; } },
          { k: 'tolFac', label: 'Tol height factor', kind: 'num', get: (e) => (e.tolFac != null ? e.tolFac : (dimBase(e).tolFac == null ? 0.7 : dimBase(e).tolFac)), set: (t, v) => { if (v <= 0) return false; t.tolFac = v; } },
        ],
      },
      { sec: 'Geometry', rows: geom },
    ];
  }

  function insertSections(ents) {
    const names = new Set(ents.map((e) => e.name));
    const singleName = names.size === 1 ? [...names][0] : null;
    const secs = [
      { sec: 'Misc', rows: [roF('Name', (e) => esc(e.name)), roF('Block objects', (e) => (doc.blocks[e.name] ? doc.blocks[e.name].ents.length : 0))] },
      {
        sec: 'Geometry',
        rows: [
          numF('x', 'Position X'), numF('y', 'Position Y'),
          { k: 'sx', label: 'Scale X', kind: 'num', get: (e) => (e.sx == null ? 1 : e.sx), set: (t, v) => { if (Math.abs(v) < 1e-12) return false; t.sx = v; } },
          { k: 'sy', label: 'Scale Y', kind: 'num', get: (e) => (e.sy == null ? 1 : e.sy), set: (t, v) => { if (v <= 0) return false; t.sy = v; } },
          degF('rot', 'Rotation'),
        ],
      },
    ];
    if (singleName) {
      const blk = doc.blocks[singleName];
      const tags = [];
      if (blk) blk.ents.forEach((k) => { if (k.type === 'attdef' && k.tag && !tags.includes(k.tag)) tags.push(k.tag); });
      ents.forEach((e) => Object.keys(e.attribs || {}).forEach((t) => { if (!tags.includes(t)) tags.push(t); }));
      if (tags.length) {
        secs.push({
          sec: 'Attributes',
          rows: tags.map((tag) => ({
            k: 'attr:' + tag, label: tag, kind: 'str',
            get: (e) => {
              if (e.attribs && e.attribs[tag] != null) return String(e.attribs[tag]);
              const def = blk && blk.ents.find((k) => k.type === 'attdef' && k.tag === tag);
              return def ? (def.def || '') : '';
            },
            set: (t, v) => { t.attribs = { ...(t.attribs || {}), [tag]: v }; },
          })),
        });
      }
    }
    return secs;
  }

  function solidSections(ents) {
    const ms = ents.map(solidMass).filter(Boolean);
    const totalVol = ms.reduce((a, m) => a + m.volume, 0);
    const totalArea = ms.reduce((a, m) => a + m.area, 0);
    const single = ents.length === 1;
    const rows = [
      roF('Solid type', (e) => esc(e.kind || 'Solid')),
      roF(single ? 'Volume' : 'Total volume', () => (ms.length ? Units.volume(totalVol) : '—')),
      roF(single ? 'Mass' : 'Total mass', () => (ms.length ? massText(totalVol) : '—')),
      roF(single ? 'Surface area' : 'Total area', () => (ms.length ? Units.area(totalArea) : '—')),
    ];
    if (single && ms[0]) {
      const b = ms[0].bbox, c = ms[0].centroid;
      rows.push(
        roF('Size', () => `${len(b.x2 - b.x1)} × ${len(b.y2 - b.y1)} × ${len(b.z2 - b.z1)} ${Units.of()}`),
        roF('Centroid', () => `X ${fmt(c[0])}  Y ${fmt(c[1])}  Z ${fmt(c[2])}`),
      );
    }
    rows.push(
      roF('Density', () => Units.density(densityOf())),
      { label: 'Report', kind: 'btn', cmd: 'MASSPROP', text: 'Mass Properties…' },
    );
    return [{ sec: '3D Geometry & Mass', rows }];
  }

  const SECTIONS = {
    line: () => [{
      sec: 'Geometry',
      rows: [
        numF('x1', 'Start X'), numF('y1', 'Start Y'), numF('x2', 'End X'), numF('y2', 'End Y'),
        roF('Delta X', (e) => len(e.x2 - e.x1)), roF('Delta Y', (e) => len(e.y2 - e.y1)),
        roF('Length', (e) => len(Ent.length(e))),
        roF('Angle', (e) => fmt(G.deg(G.normAng(Math.atan2(e.y2 - e.y1, e.x2 - e.x1)))) + '°'),
      ],
    }],
    circle: () => [{
      sec: 'Geometry',
      rows: [
        numF('cx', 'Center X'), numF('cy', 'Center Y'),
        numF('r', 'Radius', 0, true),
        { k: 'dia', label: 'Diameter', kind: 'num', get: (e) => e.r * 2, set: (t, v) => { if (v <= 0) return false; t.r = v / 2; } },
        roF('Circumference', (e) => len(Ent.length(e))),
        roF('Area', (e) => Units.area(Math.PI * e.r * e.r)),
      ],
    }],
    arc: () => [{
      sec: 'Geometry',
      rows: [
        numF('cx', 'Center X'), numF('cy', 'Center Y'),
        numF('r', 'Radius', 0, true),
        degF('a1', 'Start angle'), degF('a2', 'End angle'),
        roF('Total angle', (e) => fmt(G.deg(G.arcSpan(e.a1, e.a2))) + '°'),
        roF('Arc length', (e) => len(Ent.length(e))),
      ],
    }],
    pline: () => [
      { sec: 'Misc', rows: [boolF('closed', 'Closed')] },
      {
        sec: 'Geometry',
        rows: [
          roF('Vertices', (e) => e.pts.length),
          { k: 'sx0', label: 'Start X', kind: 'num', get: (e) => (e.pts[0] ? e.pts[0].x : 0), set: (t, v) => { if (t.pts[0]) t.pts[0].x = v; } },
          { k: 'sy0', label: 'Start Y', kind: 'num', get: (e) => (e.pts[0] ? e.pts[0].y : 0), set: (t, v) => { if (t.pts[0]) t.pts[0].y = v; } },
          { k: 'ex0', label: 'End X', kind: 'num', get: (e) => (e.pts.length ? e.pts[e.pts.length - 1].x : 0), set: (t, v) => { if (t.pts.length) t.pts[t.pts.length - 1].x = v; } },
          { k: 'ey0', label: 'End Y', kind: 'num', get: (e) => (e.pts.length ? e.pts[e.pts.length - 1].y : 0), set: (t, v) => { if (t.pts.length) t.pts[t.pts.length - 1].y = v; } },
          roF('Length', (e) => len(Ent.length(e))),
          roF('Area', (e) => (e.closed ? Units.area(Math.abs(G.polyArea(Ent.closedPolygon(e) || e.pts.map((p) => (Array.isArray(p) ? P(p[0], p[1]) : P(p.x, p.y)))))) : '—')),
        ],
      },
    ],
    ellipse: () => [{
      sec: 'Geometry',
      rows: [
        numF('cx', 'Center X'), numF('cy', 'Center Y'),
        numF('ra', 'Major radius', 0, true), numF('rb', 'Minor radius', 0, true),
        roF('Radius ratio', (e) => fmt(e.ra ? e.rb / e.ra : 0)),
        degF('rot', 'Rotation'),
        roF('Perimeter', (e) => len(Ent.length(e))),
        roF('Area', (e) => e.a1 == null ? Units.area(Math.PI * e.ra * e.rb) : 'Open arc'),
      ],
    }],
    text: () => [
      {
        sec: 'Text',
        rows: [
          strF('text', 'Contents'),
          enumF('style', 'Style', textStyleOpts, 'Standard'),
          enumF('align', 'Justify', ALIGN_OPTS, 'left'),
          numF('h', 'Height', 0, true),
          degF('rot', 'Rotation'),
          ...lookRows,
          boolF('anno', 'Annotative'),
        ],
      },
      { sec: 'Geometry', rows: [numF('x', 'Position X'), numF('y', 'Position Y')] },
    ],
    mtext: () => [
      {
        sec: 'Text',
        rows: [
          strF('text', 'Contents', true),
          enumF('style', 'Style', textStyleOpts, 'Standard'),
          enumF('align', 'Justify', ALIGN_OPTS, 'left'),
          numF('h', 'Text height', 0, true),
          numF('w', 'Defined width', 0),
          degF('rot', 'Rotation'),
          ...lookRows,
          boolF('anno', 'Annotative'),
        ],
      },
      { sec: 'Geometry', rows: [numF('x', 'Position X'), numF('y', 'Position Y')] },
    ],
    leader: () => [
      { sec: 'Text', rows: [strF('text', 'Contents', true), numF('h', 'Text height', 0, true), numF('w', 'Defined width', 0), ...lookRows] },
      { sec: 'Misc', rows: [{ k: 'landingDist', label: 'Landing dist', kind: 'num', get: (e) => (e.landingDist != null ? e.landingDist : (e.h || 3.5)), set: (t, v) => { if (v < 0) return false; t.landingDist = v; } }, boolF('anno', 'Annotative')] },
      { sec: 'Geometry', rows: [roF('Vertices', (e) => e.pts.length), { k: 'lx0', label: 'Arrow X', kind: 'num', get: (e) => (e.pts[0] ? e.pts[0].x : 0), set: (t, v) => { if (t.pts[0]) t.pts[0].x = v; } }, { k: 'ly0', label: 'Arrow Y', kind: 'num', get: (e) => (e.pts[0] ? e.pts[0].y : 0), set: (t, v) => { if (t.pts[0]) t.pts[0].y = v; } }] },
    ],
    hatch: () => [
      { sec: 'Pattern', rows: [enumF('pattern', 'Pattern name', () => Object.keys(HATCH_PATTERNS), 'ANSI31'), degF('angle', 'Angle'), numF('scale', 'Scale', 0, true)] },
      { sec: 'Misc', rows: [boolF('anno', 'Annotative')] },
      { sec: 'Geometry', rows: [roF('Area', (e) => Units.area(Math.abs(Ent.hatchArea(e.loops)))), roF('Boundaries', (e) => e.loops.length), roF('Follows boundary', (e) => (e.assoc ? 'Yes' : 'No'))] },
    ],
    spline: () => [
      { sec: 'Misc', rows: [boolF('closed', 'Closed')] },
      { sec: 'Geometry', rows: [roF('Fit points', (e) => e.pts.length), roF('Length', (e) => len(Ent.length(e)))] },
    ],
    attdef: () => [
      { sec: 'Text', rows: [strF('tag', 'Tag'), strF('prompt', 'Prompt'), strF('def', 'Default'), enumF('style', 'Style', textStyleOpts, 'Standard'), enumF('align', 'Justify', ALIGN_OPTS, 'left'), numF('h', 'Height', 0, true), degF('rot', 'Rotation')] },
      { sec: 'Misc', rows: [boolF('invisible', 'Invisible')] },
      { sec: 'Geometry', rows: [numF('x', 'Position X'), numF('y', 'Position Y')] },
    ],
    table: () => [
      { sec: 'Table', rows: [enumF('style', 'Text style', textStyleOpts, 'Standard'), numF('th', 'Text height', 0, true), boolF('titleRow', 'Title row'), roF('Columns', (e) => e.cols.length), roF('Rows', (e) => e.rows.length), degF('rot', 'Rotation')] },
      { sec: 'Geometry', rows: [numF('x', 'Position X'), numF('y', 'Position Y')] },
    ],
    image: () => [
      { sec: 'Misc', rows: [roF('Name', (e) => esc(e.name || '')), { k: 'fade', label: 'Fade (0-100)', kind: 'num', get: (e) => e.fade || 0, set: (t, v) => { t.fade = Math.max(0, Math.min(100, v)); } }] },
      { sec: 'Geometry', rows: [numF('x', 'Position X'), numF('y', 'Position Y'), numF('w', 'Width', 0, true), numF('h', 'Height', 0, true), degF('rot', 'Rotation')] },
    ],
    vport: () => [
      {
        sec: 'Misc',
        rows: [
          { k: 'scaleText', label: 'Standard scale', kind: 'enum', opts: () => Units.scales(doc), get: (e) => fmtScale(e.k), set: (t, v) => { const kk = parseScale(v); if (!kk) return false; t.k = kk; syncMap(); } },
          boolF('locked', 'Display locked'),
        ],
      },
      { sec: 'Geometry', rows: [numF('cx', 'View center X'), numF('cy', 'View center Y'), roF('Size', (e) => `${len(e.x2 - e.x1)} × ${len(e.y2 - e.y1)} ${Units.of()}`)] },
    ],
    helix: () => [{
      sec: 'Geometry',
      rows: [
        numF('cx', 'Center X'), numF('cy', 'Center Y'), numF('z', 'Elevation Z'),
        numF('r1', 'Base radius', 0, true), numF('r2', 'Top radius', 0),
        numF('h', 'Height'), numF('turns', 'Turns', 0, true),
        { k: 'ccw', label: 'Twist', kind: 'enum', opts: [{ v: '1', l: 'CCW' }, { v: '0', l: 'CW' }], get: (e) => (e.ccw !== false ? '1' : '0'), set: (t, v) => { t.ccw = v === '1'; } },
      ],
    }],
    point: () => [{ sec: 'Geometry', rows: [numF('x', 'Position X'), numF('y', 'Position Y')] }],
    xline: () => [{ sec: 'Geometry', rows: [numF('x', 'Base X'), numF('y', 'Base Y'), roF('Dir X', (e) => fmt(e.dx)), roF('Dir Y', (e) => fmt(e.dy))] }],
    ray: () => [{ sec: 'Geometry', rows: [numF('x', 'Base X'), numF('y', 'Base Y'), roF('Dir X', (e) => fmt(e.dx)), roF('Dir Y', (e) => fmt(e.dy))] }],
    region: () => [{ sec: 'Geometry', rows: [roF('Loops', (e) => e.loops.length), roF('Area', (e) => Units.area(Math.abs(Ent.hatchArea(e.loops))))] }],
    wipeout: () => [{ sec: 'Geometry', rows: [roF('Vertices', (e) => e.pts.length), roF('Show frame', () => (S.wipeoutFrame !== false ? 'Yes' : 'No'))] }],
    gdtol: (es) => ((es || []).some((e) => Array.isArray(e.rows)) ? [
      {
        sec: 'Geometric Tolerance',
        rows: [
          { k: 'tolrows', label: 'Contents', kind: 'mstr', get: (e) => tolRowsText(e), set: (t, v) => { if (!Array.isArray(t.rows)) return false; t.rows = tolRowsFrom(t.rows, v); } },
        ],
      },
      { sec: 'Geometry', rows: [numF('x', 'Position X'), numF('y', 'Position Y'), degF('rot', 'Rotation'), numF('h', 'Frame height', true)] },
    ] : [
      {
        sec: 'Geometric Tolerance',
        rows: [
          { k: 'sym', label: 'Characteristic', kind: 'enum', opts: () => (Ent.GDT_SYMBOLS || []).map((v) => ({ v, l: v })), get: (e) => e.sym || 'Position', set: (t, v) => { t.sym = v; } },
          strF('tol', 'Tolerance value'),
          boolF('dia', 'Diameter symbol (⌀)'),
          { k: 'mat', label: 'Material condition', kind: 'enum', opts: [{ v: '', l: 'None (RFS)' }, { v: 'M', l: 'MMC (Ⓜ)' }, { v: 'L', l: 'LMC (Ⓛ)' }, { v: 'R', l: 'RFS (Ⓡ)' }], get: (e) => e.mat || '', set: (t, v) => { t.mat = v; } },
          { k: 'datum1', label: 'Datum 1', kind: 'str', get: (e) => (e.datums || [])[0] || '', set: (t, v) => { const a = [...(t.datums || [])]; const val = (v || '').trim().split(/\s+/)[0] || ''; if (val) a[0] = val; else a.splice(0, 1); t.datums = a; } },
          { k: 'datum2', label: 'Datum 2', kind: 'str', get: (e) => (e.datums || [])[1] || '', set: (t, v) => { const a = [...(t.datums || [])]; while (a.length < 2) a.push(''); const val = (v || '').trim().split(/\s+/)[0] || ''; a[1] = val; t.datums = a.filter((x, i) => x || i < 2); } },
          { k: 'datum3', label: 'Datum 3', kind: 'str', get: (e) => (e.datums || [])[2] || '', set: (t, v) => { const a = [...(t.datums || [])]; while (a.length < 3) a.push(''); a[2] = (v || '').trim().split(/\s+/)[0] || ''; t.datums = a.filter((x, i) => x || i < 3); } },
        ],
      },
      { sec: 'Geometry', rows: [numF('x', 'Position X'), numF('y', 'Position Y'), degF('rot', 'Rotation'), numF('h', 'Frame height'), roF('Leader point', (e) => (e.leader ? `${fmt(e.leader.x)}, ${fmt(e.leader.y)}` : 'none'))] },
    ]),
    datum: () => [
      { sec: 'Datum Feature', rows: [strF('letter', 'Datum letter'), numF('h', 'Symbol height')] },
      { sec: 'Geometry', rows: [numF('x', 'Position X'), numF('y', 'Position Y'), degF('rot', 'Rotation'), roF('Leader point', (e) => (e.leader ? `${fmt(e.leader.x)}, ${fmt(e.leader.y)}` : 'none'))] },
    ],
    dim: dimSections,
    insert: insertSections,
    solid: solidSections,
  };

  let propTypeFilter = '*';
  let propLiveSnap = null;
  const propCollapsed = new Set();

  function updateProps() {
    const el = $('#props');
    propLiveSnap = null;
    const allEnts = [...selection].map(byId).filter(Boolean);
    const typeCounts = new Map();
    for (const e of allEnts) typeCounts.set(e.type, (typeCounts.get(e.type) || 0) + 1);
    if (propTypeFilter !== '*' && !typeCounts.has(propTypeFilter)) propTypeFilter = '*';
    const ents = propTypeFilter === '*' ? allEnts : allEnts.filter((e) => e.type === propTypeFilter);

    const sec = (title, body) => {
      const col = propCollapsed.has(title);
      return `<div class="psec" data-sec="${esc(title)}"><span class="pchev">${col ? '▸' : '▾'}</span><span>${esc(title)}</span></div><div class="psec-body${col ? ' collapsed' : ''}">${body}</div>`;
    };
    const row = (label, ctrl) => `<div class="prow"><label title="${esc(label)}">${esc(label)}</label><div>${ctrl}</div></div>`;

    let head;
    if (!allEnts.length) head = '<option value="*">No selection</option>';
    else if (typeCounts.size === 1) {
      const t = allEnts[0].type;
      head = `<option value="*">${TYPE_NAMES[t] || t}${allEnts.length > 1 ? ` (${allEnts.length})` : ''}</option>`;
    } else {
      head = `<option value="*" ${propTypeFilter === '*' ? 'selected' : ''}>All (${allEnts.length})</option>` +
        [...typeCounts.entries()].map(([t, n]) => `<option value="${t}" ${propTypeFilter === t ? 'selected' : ''}>${TYPE_NAMES[t] || t} (${n})</option>`).join('');
    }
    let html = `<select class="ptype" ${typeCounts.size <= 1 ? 'disabled' : ''}>${head}</select>`;

    if (!allEnts.length) {
      const curColorHex = doc.curColor != null && ACI[doc.curColor] ? ACI[doc.curColor] : ACI[layerOf(doc.currentLayer).color];
      const annoOpts = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500, 0.5, 0.2, 0.1];
      const curAnno = annoModel();
      if (!annoOpts.some((x) => Math.abs(x - curAnno) < 1e-9)) annoOpts.unshift(curAnno);
      html += sec('General',
        row('Color', `<div class="pcolor-wrap"><span class="pcolor-sw" style="background:${curColorHex || '#fff'}"></span><select data-gen="color">${colorOptions(doc.curColor, true)}</select></div>`) +
        row('Layer', `<select data-gen="layer">${doc.layers.map((l) => `<option ${l.name === doc.currentLayer ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select>`) +
        row('Linetype', `<select data-gen="lt">${ltOptions(doc.curLt, true)}</select>`) +
        row('Lineweight', `<select data-gen="lw">${lwOptions(doc.curLw, true)}</select>`) +
        row('Linetype scale', `<input type="number" step="any" min="0.0001" data-doc="ltScale" value="${S.ltScale}">`) +
        row('Object linetype scale', `<input type="number" step="any" min="0.0001" data-doc="curLtScale" value="${doc.curLtScale != null ? doc.curLtScale : 1}">`)
      );
      html += sec('Text & Dimension',
        row('Text style', `<select data-doc="textStyle">${textStyleOpts().map((n) => `<option ${n === S.textStyle ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`) +
        row('Text height', `<input type="text" inputmode="decimal" data-doc="textHeight" value="${S.textHeight}">`) +
        row('Dim style', `<select data-doc="dimStyle">${dimStyleOpts().map((n) => `<option ${n === S.dimStyle ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`) +
        row('Precision', `<select data-doc="precision">${PREC_OPTS.map((o) => `<option value="${o.v}" ${+o.v === S.precision ? 'selected' : ''}>${o.l}</option>`).join('')}</select>`)
      );
      html += sec('View',
        row('Annotation scale', `<select data-doc="annoScale">${annoOpts.map((f) => `<option value="${f}" ${Math.abs(f - curAnno) < 1e-9 ? 'selected' : ''}>${scaleLabel(f)}</option>`).join('')}</select>`) +
        row('Space', `<span class="ro">${space.mode === 'model' ? 'Model' : space.mode === 'paper' ? 'Paper (' + esc(curLayout().name) + ')' : 'Model through viewport'}</span>`) +
        row('Center X', `<span class="ro">${fmt(view.cx)}</span>`) +
        row('Center Y', `<span class="ro">${fmt(view.cy)}</span>`) +
        row('Objects', `<span class="ro">${(space.mode === 'paper' ? curLayout().ents : doc.entities).length}</span>`)
      );
    } else {
      const common = (k) => { const v = [...new Set(ents.map((e) => (e[k] == null ? '' : String(e[k]))))]; return v.length === 1 ? v[0] : '*'; };
      const c = common('color'), lay = common('layer'), lt = common('lt'), lw = common('lw');
      const ltsVals = [...new Set(ents.map((e) => String(+(e.ltScale == null ? 1 : e.ltScale).toFixed(6))))];
      const ltsVaries = ltsVals.length > 1, ltsCur = ltsVaries ? '' : ltsVals[0];
      const swColor = c === '*' ? 'transparent' : (c === '' ? ACI[layerOf(lay === '*' ? doc.currentLayer : lay).color] : ACI[+c]);
      html += sec('General',
        row('Color', `<div class="pcolor-wrap"><span class="pcolor-sw" style="background:${swColor || '#fff'}"></span><select data-gen="color" class="${c === '*' ? 'varies' : ''}">${c === '*' ? '<option value="*" selected>*VARIES*</option>' : ''}${colorOptions(c === '*' ? -1 : (c === '' ? null : +c), true)}</select></div>`) +
        row('Layer', `<select data-gen="layer" class="${lay === '*' ? 'varies' : ''}">${lay === '*' ? '<option value="*" selected>*VARIES*</option>' : ''}${doc.layers.map((l) => `<option ${l.name === lay ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select>`) +
        row('Linetype', `<select data-gen="lt" class="${lt === '*' ? 'varies' : ''}">${lt === '*' ? '<option value="*" selected>*VARIES*</option>' : ''}${ltOptions(lt === '*' ? '#' : lt, true)}</select>`) +
        row('Linetype scale', `<input type="number" step="any" min="0.0001" data-gen-num="ltScale" class="${ltsVaries ? 'varies' : ''}" placeholder="${ltsVaries ? '*VARIES*' : ''}" value="${ltsCur}">`) +
        row('Lineweight', `<select data-gen="lw" class="${lw === '*' ? 'varies' : ''}">${lw === '*' ? '<option value="*" selected>*VARIES*</option>' : ''}${lwOptions(lw === '*' ? -1 : (lw === '' ? null : +lw), true)}</select>`)
      );

      const activeTypes = [...new Set(ents.map((e) => e.type))];
      const fieldMap = new Map();
      const roList = [];
      if (activeTypes.length === 1) {
        const specFn = SECTIONS[activeTypes[0]];
        const secs = specFn ? specFn(ents) : [];
        let idx = 0, ridx = 0;
        const roText = (f) => {
          const vals = [...new Set(ents.map((e) => String(f.get(e))))];
          return vals.length === 1 ? vals[0] : '*VARIES*';
        };
        for (const s of secs) {
          let body = '';
          for (const f of s.rows) {
            if (f.kind === 'btn') {
              body += row(f.label, `<button class="btn" style="padding:2px 8px" data-cmd="${esc(f.cmd)}">${esc(f.text)}</button>`);
              continue;
            }
            if (f.kind === 'ro') {
              const rid = 'pr' + (++ridx);
              roList.push([rid, f]);
              body += row(f.label, `<span class="ro" data-rid="${rid}">${roText(f)}</span>`);
              continue;
            }
            const fid = 'pf' + (++idx);
            fieldMap.set(fid, f);
            const rawVals = ents.map((e) => f.get(e));
            const normKey = (v) => (f.kind === 'num' || f.kind === 'deg' ? String(+(+v).toFixed(6)) : String(v == null ? '' : v));
            const uniq = [...new Set(rawVals.map(normKey))];
            const varies = uniq.length > 1;
            const cur = varies ? '' : rawVals[0];
            if (f.kind === 'bool' || f.kind === 'enum') {
              const optsRaw = f.kind === 'bool' ? [{ v: '0', l: 'No' }, { v: '1', l: 'Yes' }] : (typeof f.opts === 'function' ? f.opts() : f.opts);
              const opts = optsRaw.map((o) => (typeof o === 'string' ? { v: o, l: o } : o));
              const hasCur = !varies && opts.some((o) => o.v === String(cur));
              body += row(f.label,
                `<select data-fid="${fid}" class="${varies ? 'varies' : ''}">` +
                (varies ? '<option value="*" selected>*VARIES*</option>' : '') +
                (varies || hasCur ? '' : `<option value="${esc(cur)}" selected>${esc(cur)}</option>`) +
                opts.map((o) => `<option value="${esc(o.v)}" ${!varies && o.v === String(cur) ? 'selected' : ''}>${esc(o.l)}</option>`).join('') +
                '</select>'
              );
            } else if (f.kind === 'mstr') {
              body += row(f.label, `<textarea data-fid="${fid}" rows="2" class="${varies ? 'varies' : ''}" placeholder="${varies ? '*VARIES*' : ''}">${varies ? '' : esc(cur)}</textarea>`);
            } else if (f.kind === 'str') {
              /* a field with a default (dimension text): with no override, the field holds the default text itself, ready to edit */
              let def = null;
              if (!varies && f.ph && ents.length === 1) { try { def = String(f.ph(ents[0]) || ''); } catch (err) { def = null; } }
              let shown = varies ? '' : (cur === '' && def != null ? def : cur);
              if (!varies && def != null && f.shown) { try { shown = f.shown(ents[0]); } catch (err) { /* keep */ } }
              body += row(f.label, `<input type="text" data-fid="${fid}" class="${varies ? 'varies' : ''}" placeholder="${varies ? '*VARIES*' : esc(def || '')}"${def != null ? ` data-def="${esc(def)}"` : ''}${f.tip ? ` title="${esc(f.tip)}"` : ''} value="${esc(shown)}">`);
            } else {
              const valStr = varies ? '' : String(+(+cur).toFixed(6));
              body += row(f.label, `<input type="text" inputmode="decimal" autocomplete="off" spellcheck="false" data-num data-fid="${fid}" class="${varies ? 'varies' : ''}" placeholder="${varies ? '*VARIES*' : ''}" value="${valStr}">`);
            }
          }
          html += sec(s.sec, body);
        }
      } else {
        const ms = ents.every((e) => e.type === 'solid') ? ents.map(solidMass).filter(Boolean) : [];
        if (ms.length) {
          const vol = ms.reduce((a, m) => a + m.volume, 0);
          html += sec('3D Geometry & Mass',
            row('Solids', `<span class="ro">${ms.length}</span>`) +
            row('Total volume', `<span class="ro">${Units.volume(vol)}</span>`) +
            row('Total mass', `<span class="ro">${massText(vol)}</span>`) +
            row('Full report', '<button class="btn" style="padding:2px 8px" data-cmd="MASSPROP">Mass Properties…</button>')
          );
        }
      }

      el.innerHTML = html;
      const ids = ents.map((e) => e.id);
      const applyLive = (f, raw, commit) => {
        if ((f.kind === 'enum' || f.kind === 'bool') && raw === '*') return;
        let v = raw;
        if (f.kind === 'num' || f.kind === 'deg') {
          if (String(raw).trim() === '' || raw === '-' || raw === '.') return;
          v = f.kind === 'deg' ? Units.angle(raw) : Units.parse(raw);
          if (v == null) { if (commit) updateProps(); return; }
        }
        if (!propLiveSnap) propLiveSnap = serialize();
        let changed = false;
        ids.forEach((id) => {
          const cur = byId(id);
          if (cur && isEditable(cur)) {
            const t = Ent.clone(cur);
            if (f.set(t, v) !== false) { replaceEntity(id, t); changed = true; }
          }
        });
        if (!changed) return;
        const liveEnts = ids.map(byId).filter(Boolean);
        for (const [rid, rf] of roList) {
          const sp = el.querySelector(`[data-rid="${rid}"]`);
          if (sp) {
            const vals = [...new Set(liveEnts.map((e) => String(rf.get(e))))];
            sp.innerHTML = vals.length === 1 ? vals[0] : '*VARIES*';
          }
        }
        render();
        if (commit) {
          if (propLiveSnap && serialize() !== propLiveSnap) {
            if (window.Cons && !Cons.afterEdit(doc, propLiveSnap)) restore(propLiveSnap);
            else { pushUndo(propLiveSnap); autosave(); }
          }
          propLiveSnap = null;
          refreshAll();
        }
      };
      el.querySelectorAll('[data-fid]').forEach((inp) => {
        const f = fieldMap.get(inp.dataset.fid);
        if (!f) return;
        /* default text left as it is = no override; text added around it keeps the measurement as <> */
        const def = inp.dataset.def;
        const val = () => {
          const v = inp.value;
          if (def == null) return v;
          if (v.trim() === def || !v.trim()) return '';
          return def && v.includes(def) ? v.replace(def, '<>').trim() : v;
        };
        if (inp.tagName !== 'SELECT') inp.oninput = () => applyLive(f, val(), false);
        inp.onchange = () => applyLive(f, val(), true);
        inp.onblur = () => {
          if (propLiveSnap) {
            if (serialize() !== propLiveSnap) { pushUndo(propLiveSnap); autosave(); }
            propLiveSnap = null;
          }
        };
      });
    }

    if (!allEnts.length) el.innerHTML = html;

    el.querySelector('.ptype').onchange = (ev) => { propTypeFilter = ev.target.value; updateProps(); };
    el.querySelectorAll('.psec[data-sec]').forEach((h) => {
      h.onclick = () => {
        const s = h.dataset.sec;
        const body = h.nextElementSibling;
        const collapsed = propCollapsed.has(s);
        if (collapsed) propCollapsed.delete(s); else propCollapsed.add(s);
        if (body) body.classList.toggle('collapsed', !collapsed);
        const chev = h.querySelector('.pchev');
        if (chev) chev.textContent = collapsed ? '▾' : '▸';
      };
    });
    el.querySelectorAll('select[data-gen]').forEach((s) => {
      s.onchange = () => applyGeneral(s.dataset.gen, s.value, s, allEnts.length ? ents : null);
    });
    el.querySelectorAll('[data-gen-num]').forEach((inp) => {
      const k = inp.dataset.genNum;
      inp.oninput = () => {
        const v = parseFloat(inp.value);
        if (!(isFinite(v) && v > 0)) return;
        if (!propLiveSnap) propLiveSnap = serialize();
        const subset = allEnts.length ? ents : null;
        const targets = subset || [...selection].map(byId).filter(Boolean);
        targets.forEach((e) => { if (!isEditable(e)) return; const t = Ent.clone(e); if (Math.abs(v - 1) < 1e-9) delete t[k]; else t[k] = v; replaceEntity(e.id, t); });
        render();
      };
      inp.onchange = () => {
        const v = parseFloat(inp.value);
        if (!(isFinite(v) && v > 0)) { if (propLiveSnap) { restore(propLiveSnap); propLiveSnap = null; render(); } updateProps(); return; }
        if (propLiveSnap) {
          if (serialize() !== propLiveSnap) { pushUndo(propLiveSnap); autosave(); }
          propLiveSnap = null;
          refreshAll();
        } else applyGeneral(k, String(v), inp, allEnts.length ? ents : null);
      };
      inp.onblur = () => {
        if (propLiveSnap) { if (serialize() !== propLiveSnap) { pushUndo(propLiveSnap); autosave(); } propLiveSnap = null; }
      };
    });
    el.querySelectorAll('[data-doc]').forEach((inp) => {
      const applyDoc = (commit) => {
        const k = inp.dataset.doc;
        if (k === 'ltScale') { const v = parseFloat(inp.value); if (isFinite(v) && v > 0) S.ltScale = v; else if (!commit) return; }
        else if (k === 'curLtScale') { const v = parseFloat(inp.value); if (isFinite(v) && v > 0) doc.curLtScale = v; else if (!commit) return; }
        else if (k === 'textHeight') { const v = Ent.read(inp.value); if (isFinite(v) && v > 0) S.textHeight = v; else if (!commit) return; }
        else if (k === 'textStyle') S.textStyle = inp.value;
        else if (k === 'dimStyle') S.dimStyle = inp.value;
        else if (k === 'precision') { S.precision = Math.max(0, Math.min(8, parseInt(inp.value, 10) || 0)); Ent.precision = S.precision; }
        else if (k === 'annoScale') { const v = parseFloat(inp.value); if (isFinite(v) && v > 0) recordChange(() => { doc.annoScale = v; }); }
        styleVersion++;
        if (commit) { autosave(); refreshStyleControls(); refreshAll(); } else render();
      };
      if (inp.tagName !== 'SELECT') inp.oninput = () => applyDoc(false);
      inp.onchange = () => applyDoc(true);
    });
  }
  /* General property change: applies to selection (or filtered subset), or sets the current default when nothing is selected */
  function applyGeneral(key, value, srcEl, subset) {
    if (value === '*') return;
    if (key === 'color' && value === 'more') { openAciPicker(srcEl, (c) => applyGeneral('color', String(c), null, subset)); refreshPropControls(); return; }
    const ents = subset || [...selection].map(byId).filter(Boolean);
    const conv = (v) => (v === '' ? undefined : key === 'color' || key === 'lw' || key === 'ltScale' ? +v : v);
    if (!ents.length) {
      if (key === 'layer') doc.currentLayer = value;
      else if (key === 'color') doc.curColor = conv(value);
      else if (key === 'lt') doc.curLt = conv(value);
      else if (key === 'lw') doc.curLw = conv(value);
      else if (key === 'ltScale') { const v = conv(value); if (isFinite(v) && v > 0) doc.curLtScale = v; }
      autosave(); refreshAll();
      return;
    }
    recordChange(() => ents.forEach((e) => {
      if (!isEditable(e)) return;
      const t = Ent.clone(e);
      const v = conv(value);
      if (v === undefined || (key === 'ltScale' && (!isFinite(v) || v <= 0 || Math.abs(v - 1) < 1e-9))) delete t[key]; else t[key] = v;
      replaceEntity(e.id, t);
    }));
  }

  /* ---------- ACI color picker ---------- */
  function openAciPicker(anchor, cb) {
    const el = $('#aciPicker');
    let h = '<div class="aci-title">Select Color — Color Index (ACI)</div><div class="aci-grid">';
    for (let i = 10; i <= 249; i++) h += `<button style="background:${ACI[i]}" data-c="${i}" title="Index color: ${i}"></button>`;
    h += '</div><div class="aci-row">';
    for (let i = 1; i <= 9; i++) h += `<button style="background:${ACI[i]}" data-c="${i}" title="${ACI_NAMES[i]} (${i})"></button>`;
    h += '<span class="sp"></span>';
    for (let i = 250; i <= 255; i++) h += `<button style="background:${ACI[i]}" data-c="${i}" title="Index color: ${i}"></button>`;
    h += '</div>';
    el.innerHTML = h;
    el.style.display = 'block';
    const r = anchor ? anchor.getBoundingClientRect() : { left: innerWidth / 2 - 200, bottom: 200 };
    el.style.left = Math.max(4, Math.min(r.left, innerWidth - el.offsetWidth - 8)) + 'px';
    el.style.top = Math.min(r.bottom + 4, innerHeight - el.offsetHeight - 8) + 'px';
    el.onclick = (ev) => { const b = ev.target.closest('button[data-c]'); if (!b) return; el.style.display = 'none'; cb(+b.dataset.c); };
  }

  /* ---------- Ribbon property dropdowns ---------- */
  function refreshPropControls() {
    const ents = [...selection].map(byId).filter(Boolean);
    const common = (k, cur) => {
      if (!ents.length) return cur == null ? '' : String(cur);
      const v = [...new Set(ents.map((e) => (e[k] == null ? '' : String(e[k]))))];
      return v.length === 1 ? v[0] : '*';
    };
    const c = common('color', doc.curColor), lt = common('lt', doc.curLt), lw = common('lw', doc.curLw);
    const cS = $('#rbColor'), ltS = $('#rbLtype'), lwS = $('#rbLw');
    cS.innerHTML = (c === '*' ? '<option value="*" selected>*VARIES*</option>' : '') + colorOptions(c === '*' ? -1 : (c === '' ? null : +c), true);
    ltS.innerHTML = (lt === '*' ? '<option value="*" selected>*VARIES*</option>' : '') + ltOptions(lt === '*' ? '#' : lt, true);
    lwS.innerHTML = (lw === '*' ? '<option value="*" selected>*VARIES*</option>' : '') + lwOptions(lw === '*' ? -1 : (lw === '' ? null : +lw), true);
    const ci = c === '*' || c === '' ? null : +c;
    cS.style.borderLeft = `10px solid ${ci != null ? ACI[ci] : ACI[layerOf(doc.currentLayer).color]}`;
  }
  $('#rbColor').onchange = (ev) => applyGeneral('color', ev.target.value, ev.target);
  $('#rbLtype').onchange = (ev) => applyGeneral('lt', ev.target.value);
  $('#rbLw').onchange = (ev) => applyGeneral('lw', ev.target.value);

  /* ---------- Layers: ribbon dropdown + Layer Properties Manager ---------- */
  const eyeIcon = (on) => `<svg class="ico" viewBox="0 0 20 20">${on ? '<path class="fy" d="M10 3a5 5 0 00-3 9v2h6v-2a5 5 0 00-3-9z"/><path d="M8 16.5h4"/>' : '<path d="M10 3a5 5 0 00-3 9v2h6v-2a5 5 0 00-3-9z" opacity=".5"/><path d="M8 16.5h4"/>'}</svg>`;
  const lockIcon = (on) => `<svg class="ico" viewBox="0 0 20 20">${on ? '<rect class="y" x="4.5" y="9" width="11" height="8" rx="1.3"/><path class="y" d="M7 9V6.5a3 3 0 016 0V9"/>' : '<rect x="4.5" y="9" width="11" height="8" rx="1.3" opacity=".6"/><path d="M7 9V6.5a3 3 0 015.8-1" opacity=".6"/>'}</svg>`;
  const freezeIcon = (on) => `<svg class="ico" viewBox="0 0 20 20"><path class="${on ? 'a' : ''}" d="M10 2v16M3 6l14 8M17 6L3 14"${on ? '' : ' opacity=".45"'}/><path class="${on ? 'a' : ''}" d="M7 4l3 2 3-2M7 16l3-2 3 2"${on ? '' : ' opacity=".45"'}/></svg>`;
  const plotIcon = (on) => `<svg class="ico" viewBox="0 0 20 20"><path d="M5 7V3h10v4"/><rect x="2.5" y="7" width="15" height="6.5" rx="1"/><path d="M5.5 11.5h9v5.5h-9z"/>${on ? '' : '<path class="r" d="M3 17L17 3"/>'}</svg>`;

  function refreshLayerDD() {
    const dd = $('#rbLayerDD');
    const ents = [...selection].map(byId).filter(Boolean);
    const names = [...new Set(ents.map((e) => e.layer))];
    const shown = ents.length ? (names.length === 1 ? layerOf(names[0]) : null) : layerOf(doc.currentLayer);
    const rowHTML = (l) => `${eyeIcon(l.visible !== false)}${lockIcon(l.locked)}<span class="swatch" style="background:${ACI[l.color]}"></span><span class="lname">${esc(l.name)}</span>`;
    dd.innerHTML = `<div class="dd-cur">${shown ? rowHTML(shown) : '<span class="lname varies">*VARIES*</span>'}${UI.svg('chevdown', 'chev')}</div>`;
    dd.querySelector('.dd-cur').onclick = (ev) => {
      ev.stopPropagation();
      const m = $('#layerMenu');
      if (m.style.display === 'block') { m.style.display = 'none'; return; }
      m.innerHTML = doc.layers.map((l, i) => `<div class="lrow ${l.name === doc.currentLayer ? 'cur' : ''}" data-i="${i}">
        <button class="ib" data-act="vis" title="On/Off">${eyeIcon(l.visible !== false)}</button><button class="ib" data-act="frz" title="Freeze/Thaw">${freezeIcon(l.frozen)}</button><button class="ib" data-act="lock" title="Lock/Unlock">${lockIcon(l.locked)}</button>
        <span class="swatch" style="background:${ACI[l.color]}"></span><span class="lname">${esc(l.name)}</span></div>`).join('');
      const r = dd.getBoundingClientRect();
      m.style.left = r.left + 'px'; m.style.top = r.bottom + 2 + 'px'; m.style.minWidth = r.width + 'px';
      m.style.display = 'block';
      m.onclick = (e2) => {
        const rowEl = e2.target.closest('.lrow'); if (!rowEl) return;
        const l = doc.layers[+rowEl.dataset.i];
        const act = e2.target.closest('[data-act]');
        if (act) {
          const a = act.dataset.act;
          if (a === 'frz' && l.name === doc.currentLayer) log('The current layer cannot be frozen.', 'err');
          else recordChange(() => {
            if (a === 'vis') l.visible = l.visible === false;
            else if (a === 'frz') { l.frozen = !l.frozen; l.visible = !l.frozen; }
            else l.locked = !l.locked;
          });
          m.style.display = 'none'; dd.querySelector('.dd-cur').click();
          return;
        }
        m.style.display = 'none';
        applyGeneral('layer', l.name);
      };
    };
  }

  let lmSel = null;
  function refreshLayers() {
    refreshLayerDD();
    $('#curLayerName').textContent = doc.currentLayer;
    const tb = $('#layerTable tbody');
    if (!tb) return;
    const used = new Set([...doc.entities, ...doc.layouts.flatMap((L) => L.ents)].map((e) => e.layer));
    const vp = curVport();
    tb.innerHTML = doc.layers.map((l, i) => {
      const vpFrz = isVpFrozen(l.name);
      return `<tr class="${lmSel === l.name ? 'sel' : ''}" data-i="${i}">
      <td class="st">${l.name === doc.currentLayer ? '<span class="curmark">✔</span>' : `<span class="dot ${used.has(l.name) ? 'used' : ''}"></span>`}</td>
      <td><input class="lname" value="${esc(l.name)}" ${l.name === '0' ? 'readonly' : ''}></td>
      <td><button class="ib" data-act="vis" title="On/Off">${eyeIcon(l.visible !== false)}</button></td>
      <td><button class="ib" data-act="frz" title="Freeze/Thaw">${freezeIcon(l.frozen)}</button></td>
      <td><button class="ib" data-act="vpfrz" title="${vp ? 'VP Freeze/Thaw in active viewport' : 'Switch into a layout viewport (MSPACE) to freeze per viewport'}">${freezeIcon(vpFrz)}</button></td>
      <td><button class="ib" data-act="lock" title="Lock/Unlock">${lockIcon(l.locked)}</button></td>
      <td><span class="swatch" style="background:${ACI[l.color]}"></span><select data-act="color">${colorOptions(l.color, false)}</select></td>
      <td><select data-act="lt">${ltOptions(l.lt, false)}</select></td>
      <td><select data-act="lw">${lwOptions(l.lw, false)}</select></td>
      <td><input class="ltransp" data-act="transp" type="number" min="0" max="90" step="5" value="${l.transp || 0}" title="Transparency (0-90%)" style="width:52px"></td>
      <td><button class="ib" data-act="plot" title="Plot / No Plot">${plotIcon(l.plot !== false)}</button></td>
      <td><input class="ldesc" data-act="desc" value="${esc(l.desc || '')}" placeholder="—" style="width:120px"></td>
    </tr>`;
    }).join('');
    $('#lmCount').textContent = `All: ${doc.layers.length} layers displayed of ${doc.layers.length} total layers`;
    tb.querySelectorAll('tr').forEach((tr) => {
      const l = doc.layers[+tr.dataset.i];
      tr.onclick = (ev) => { if (ev.target.closest('select,input,button')) return; lmSel = l.name; refreshLayers(); };
      tr.ondblclick = (ev) => { if (ev.target.closest('select,button')) return; doc.currentLayer = l.name; autosave(); refreshAll(); };
      tr.querySelector('.lname').onfocus = () => { lmSel = l.name; tb.querySelectorAll('tr').forEach((x) => x.classList.toggle('sel', x === tr)); };
      tr.querySelector('.lname').onchange = (ev) => {
        const nn = ev.target.value.trim();
        if (!nn || doc.layers.some((x) => x.name === nn)) { log('Invalid or duplicate layer name.', 'err'); ev.target.value = l.name; return; }
        recordChange(() => {
          const old = l.name;
          doc.entities = doc.entities.map((e) => (e.layer === old ? { ...e, layer: nn } : e));
          doc.layouts.forEach((L) => { L.ents = L.ents.map((e) => (e.layer === old ? { ...e, layer: nn } : e)); });
          if (doc.currentLayer === old) doc.currentLayer = nn;
          l.name = nn; lmSel = nn;
        });
      };
      tr.querySelector('[data-act=vis]').onclick = () => recordChange(() => { l.visible = l.visible === false; if (!l.visible) ents().forEach((e) => { if (e.layer === l.name) selection.delete(e.id); }); });
      tr.querySelector('[data-act=frz]').onclick = () => {
        if (l.name === doc.currentLayer) { log('The current layer cannot be frozen.', 'err'); return; }
        recordChange(() => { l.frozen = !l.frozen; l.visible = !l.frozen; if (l.frozen) ents().forEach((e) => { if (e.layer === l.name) selection.delete(e.id); }); });
      };
      tr.querySelector('[data-act=vpfrz]').onclick = () => {
        const v = curVport();
        if (!v) { log('VP Freeze requires an active layout viewport (double-click inside a viewport or run MSPACE).', 'muted'); return; }
        recordChange(() => {
          v.vpFrozen = Array.isArray(v.vpFrozen) ? v.vpFrozen.slice() : [];
          const idx = v.vpFrozen.indexOf(l.name);
          if (idx >= 0) v.vpFrozen.splice(idx, 1); else v.vpFrozen.push(l.name);
        });
      };
      tr.querySelector('[data-act=lock]').onclick = () => recordChange(() => { l.locked = !l.locked; });
      tr.querySelector('[data-act=plot]').onclick = () => recordChange(() => { l.plot = l.plot === false; });
      tr.querySelector('[data-act=transp]').onchange = (ev) => {
        const v = Math.max(0, Math.min(90, Math.round(+ev.target.value || 0)));
        ev.target.value = v;
        recordChange(() => { l.transp = v; });
      };
      tr.querySelector('[data-act=desc]').onchange = (ev) => recordChange(() => { l.desc = ev.target.value; });
      tr.querySelector('[data-act=color]').onchange = (ev) => {
        if (ev.target.value === 'more') { openAciPicker(ev.target, (c) => recordChange(() => { l.color = c; })); refreshLayers(); return; }
        recordChange(() => { l.color = +ev.target.value; });
      };
      tr.querySelector('[data-act=lt]').onchange = (ev) => recordChange(() => { l.lt = ev.target.value; });
      tr.querySelector('[data-act=lw]').onchange = (ev) => recordChange(() => { l.lw = +ev.target.value; });
    });
  }
  $('#lmNew').onclick = () => {
    let i = 1;
    while (doc.layers.some((l) => l.name === 'Layer' + i)) i++;
    const colors = [1, 2, 3, 4, 5, 6, 30, 8];
    recordChange(() => { doc.layers.push(newLayer('Layer' + i, colors[(i - 1) % colors.length])); lmSel = 'Layer' + i; });
    const inp = [...$$('#layerTable .lname')].pop(); if (inp) { inp.focus(); inp.select(); }
  };
  $('#lmDelete').onclick = () => {
    const l = doc.layers.find((x) => x.name === lmSel);
    if (!l) { log('Select a layer in the list first.', 'err'); return; }
    if (l.name === '0') { log('Layer 0 cannot be deleted.', 'err'); return; }
    if (l.name === doc.currentLayer) { log('The current layer cannot be deleted.', 'err'); return; }
    if ([...doc.entities, ...doc.layouts.flatMap((L) => L.ents)].some((e) => e.layer === l.name)) { log(`Layer "${l.name}" contains objects and cannot be deleted.`, 'err'); return; }
    recordChange(() => { doc.layers = doc.layers.filter((x) => x !== l); lmSel = null; });
  };
  $('#lmCurrent').onclick = () => {
    if (!lmSel) { log('Select a layer in the list first.', 'err'); return; }
    doc.currentLayer = lmSel; autosave(); refreshAll();
  };

  /* ---------- Drafting settings dialog ---------- */
  function selectSettingsTab(tabIdx) {
    const idx = String(tabIdx == null ? 0 : tabIdx);
    $$('#dlgSettings [data-stab]').forEach((x) => { const on = x.dataset.stab === idx; x.classList.toggle('on', on); x.setAttribute('aria-selected', on ? 'true' : 'false'); });
    $$('#dlgSettings [data-stabpane]').forEach((p) => { p.hidden = p.dataset.stabpane !== idx; });
  }
  function openSettingsTab(tabIdx) {
    selectSettingsTab(tabIdx);
    togglePalette('#dlgSettings', true);
  }
  $$('#dlgSettings [data-stab]').forEach((b) => {
    b.onclick = () => selectSettingsTab(b.dataset.stab);
  });
  /* ---- the unit of the drawing (tab Units) ---- */
  const FRACS = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((n) => [n, n ? `1/${2 ** n}` : '1']), formatsOf = (u) => Object.entries(Units.FORMATS).filter(([f]) => f === 'decimal' || f === 'scientific' || u === 'in' || (u === 'ft' && f === 'fractional'));
  const dlgUnit = () => ({ units: $('#duUnit').value, lunits: $('#duFormat').value, lprec: +$('#duFrac').value });
  function fillUnits(d) {
    const opt = (l, now) => l.map(([v, n]) => `<option value="${v}" ${String(v) === String(now) ? 'selected' : ''}>${esc(n)}</option>`).join(''), fs = formatsOf(d.units), f = fs.some(([v]) => v === d.lunits) ? d.lunits : 'decimal';
    $('#duUnit').innerHTML = opt(Object.entries(Units.NAME), d.units); $('#duFormat').innerHTML = opt(fs, f); $('#duFrac').innerHTML = opt(FRACS, d.lprec);
    $('#duFracRow').hidden = f !== 'fractional' && f !== 'architectural'; const nu = $('#dlgSettings [data-set="newUnit"]'); nu.innerHTML = opt(Object.entries(Units.KINDS).map(([k, q]) => [k, q.name]), nu.value || S.newUnit);
  }
  $('#duUnit').onchange = $('#duFormat').onchange = () => {      // the sizes below change with it: those last used with that unit
    const d = dlgUnit(); fillUnits(d); const k = Units.kindOf(dlgUnit()), own = k === Units.kindOf(doc) ? S : { ...Units.KINDS[k].S, ...(S.unitSets || {})[k] };
    for (const q of Units.KEYS) { const el = $(`#dlgSettings [data-set="${q}"]`); if (el && own[q] != null) el.value = own[q]; }
  };
  /* everything drawn becomes f times as large, sheets keep their picture */
  function scaleDrawing(f) {
    doc.entities = Ent.sized(doc.entities, f); for (const L of doc.layouts) for (const v of L.ents) if (v.type === 'vport') { v.cx *= f; v.cy *= f; v.k /= f; }
    doc.dimStyles = Object.fromEntries(Object.entries(doc.dimStyles).map(([n, s]) => [n, { ...s, scale: (s.scale > 0 ? s.scale : 1) * f }])); doc.ltScale = S.ltScale * f; if (doc.ucs) doc.ucs = { ...doc.ucs, ox: (doc.ucs.ox || 0) * f, oy: (doc.ucs.oy || 0) * f, ...(doc.ucs.pl ? { pl: { ...doc.ucs.pl, o: { x: doc.ucs.pl.o.x * f, y: doc.ucs.pl.o.y * f, z: (doc.ucs.pl.o.z || 0) * f } } } : {}) };
  }
  function setUnits(d, scale) {
    const old = Units.of(), same = d.units === old && d.lunits === Units.format() && (d.lprec === Units.prec() || $('#duFracRow').hidden); if (same) return;
    const f = Units.MM[old] / Units.MM[d.units], some = doc.entities.length > 0, tied = (doc.constraints || []).some((c) => c.param); if (scale && f !== 1 && tied) { log('This drawing has sizes held by constraints, so it cannot be scaled to another unit. Nothing was changed.', 'err'); return; }
    recordChange(() => {
      if (scale && f !== 1 && some) scaleDrawing(f); else if (!some) delete doc.ltScale;
      doc.units = d.units; if (d.lunits === 'decimal') { delete doc.lunits; delete doc.lprec; } else { doc.lunits = d.lunits; doc.lprec = d.lprec; } Units.addStyle(doc, Units.kindOf(doc));
      if (!some) for (const L of doc.layouts) if (!L.init) Object.assign(L, { unit: undefined }, newLayout(L.name, doc));
    });
    if (f !== 1 && (!some || scale)) zoomExtents(); log(`Units: ${Units.NAME[Units.of()]}, ${Units.FORMATS[Units.format()].toLowerCase()}.${f !== 1 && some ? scale ? ` What is drawn was scaled by ${+f.toPrecision(8)} and keeps its real size.` : ' The numbers of the drawing stayed as they are.' : ''}`);
  }
  const STR_SETTINGS = new Set(['newUnit', 'startViews', 'uiStyle', 'uiMode', 'view3dQuality', 'iconSize', 'cursorStyle', 'cursorColor']);
  const DEFAULT_TRUE_BOOL = new Set(['dynPointer', 'dynDim', 'dynPrompts', 'menuBar', 'cursorAuto']);
  function loadSettingsDialog() {
    $$('#dlgSettings [data-set]').forEach((el) => {
      const k = el.dataset.set;
      if (el.type === 'checkbox') el.checked = DEFAULT_TRUE_BOOL.has(k) ? S[k] !== false : !!S[k];
      else el.value = S[k];
    });
    fillUnits({ units: Units.of(), lunits: Units.format(), lprec: Units.prec() }); $('#duScale').checked = false;
    $$('#dlgSettings [data-osnap]').forEach((cb) => { cb.checked = !!S.osnapModes[cb.dataset.osnap]; });
    CadoraCursor.preview();
  }
  $('#dsOk').onclick = () => {
    setUnits(dlgUnit(), $('#duScale').checked);
    $$('#dlgSettings [data-set]').forEach((el) => {
      const k = el.dataset.set;
      if (el.type === 'checkbox') S[k] = el.checked;
      else if (STR_SETTINGS.has(k)) S[k] = el.value;
      else { const v = Ent.read(el.value); if (isFinite(v) && v >= (+el.min || 0) && v > (k === 'precision' || k === 'crossSize' ? -1 : 0)) S[k] = v; }
    });
    S.precision = Math.min(8, Math.round(S.precision));
    S.crossSize = Math.max(1, Math.min(100, Math.round(S.crossSize)));
    { const n = CadoraCursor.norm(S); S.cursorStyle = n.style; S.cursorWidth = n.width; S.pickBox = n.box; }
    Ent.precision = S.precision;
    $$('#dlgSettings [data-osnap]').forEach((cb) => { S.osnapModes[cb.dataset.osnap] = cb.checked; });
    if (S.ortho && S.polar) S.polar = false;
    $('#dlgSettings').hidden = true;
    applyUiTheme();
    if (menuBarEl) menuBarEl.hidden = S.menuBar === false;
    autosave(); syncStatus(); refreshAll(); cmdInput.focus();
  };
  $('#dsCancel').onclick = () => { $('#dlgSettings').hidden = true; cmdInput.focus(); };
  $('#dsAll').onclick = () => $$('#dlgSettings [data-osnap]').forEach((cb) => { cb.checked = true; });
  $('#dsNone').onclick = () => $$('#dlgSettings [data-osnap]').forEach((cb) => { cb.checked = false; });

  /* ---------- ribbon numeric fields ---------- */
  function bindField(id, key, after) {
    const el = $(id);
    if (!el) return;
    el.value = S[key];
    el.oninput = () => { const v = Ent.read(el.value); if (isFinite(v) && v > 0) { S[key] = v; if (after) after(); render(); } };
    el.onchange = () => { const v = Ent.read(el.value); if (isFinite(v) && v > 0) { S[key] = v; autosave(); if (after) after(); render(); } else el.value = S[key]; };
  }

  /* ================================ Status bar ================================ */
  function syncStatus() {
    $$('[data-toggle]').forEach((b) => b.classList.toggle('on', !!S[b.dataset.toggle]));
    $('#viewcube').hidden = !S.viewCube;
    $('#navbar').hidden = !S.navBar;
    $('#cmdWrap').classList.toggle('hidden', !S.cmdLine);
    syncCmdMini();
    if (syncUnits()) refreshStyleControls(); $('#unitsLabel').textContent = Units.label(); $('#unitsLabel').title = `Drawing unit: ${Units.NAME[Units.of()]}. Click to change (UNITS).`;
    ['#rbTextH', '#rbDimH', '#rbLtScale'].forEach((id) => { const el = $(id); if (el && document.activeElement !== el) el.value = S[{ '#rbTextH': 'textHeight', '#rbDimH': 'dimHeight', '#rbLtScale': 'ltScale' }[id]]; });
  }
  $('#unitsLabel').onclick = () => openSettingsTab(4);
  $$('[data-toggle]').forEach((b) => {
    b.onclick = () => { toggle(b.dataset.toggle); cmdInput.focus(); };
    b.oncontextmenu = (ev) => { ev.preventDefault(); togglePalette('#dlgSettings', true); };
  });
  /* status bar menus that open upwards, like AutoCAD's */
  function menuAbove(btn, items) {
    const r = btn.getBoundingClientRect();
    showMenu(ctxEl, items, r.left, r.top);
    ctxEl.style.top = Math.max(4, r.top - ctxEl.offsetHeight - 2) + 'px';
  }
  const OSNAP_ITEMS = [['end', 'Endpoint'], ['mid', 'Midpoint'], ['cen', 'Center'], ['gcen', 'Geometric Center'], ['node', 'Node'], ['quad', 'Quadrant'], ['int', 'Intersection'], ['ins', 'Insertion'], ['per', 'Perpendicular'], ['tan', 'Tangent'], ['nea', 'Nearest']];
  $('#annoBtn').onclick = (ev) => {
    if (space.mode !== 'model') { log('In a layout, annotative objects follow each viewport\'s scale (select the viewport and set its scale in Properties).', 'muted'); }
    const scales = (Array.isArray(doc.scaleList) && doc.scaleList.length) ? doc.scaleList : ANNO_SCALES;
    const items = scales.map((f) => ({ label: `${annoModel() === f ? '✓' : ' '}  ${scaleLabel(f)}`, fn: () => { recordChange(() => { doc.annoScale = f; }); styleVersion++; render(); log(`Annotation scale: ${scaleLabel(f)}`, 'muted'); } }));
    items.push('-', { label: 'Custom…', fn: () => startCommand('CANNOSCALE') }, { label: 'Edit Scale List…', fn: () => startCommand('SCALELISTEDIT') }, { label: `${S.annoNew ? '✓' : ' '}  New text/dims/hatch are annotative`, fn: () => { S.annoNew = !S.annoNew; autosave(); log(`New annotation objects are ${S.annoNew ? '' : 'not '}annotative.`, 'muted'); } });
    menuAbove(ev.currentTarget, items);
  };
  $('#osnapArrow').onclick = (ev) => {
    const items = OSNAP_ITEMS.map(([k, n]) => ({ label: `${S.osnapModes[k] ? '✓' : ' '}  ${n}`, fn: () => { S.osnapModes[k] = !S.osnapModes[k]; if (S.osnapModes[k]) S.osnap = true; syncStatus(); autosave(); log(`<${n} snap ${S.osnapModes[k] ? 'on' : 'off'}>`, 'muted'); } }));
    items.push('-', { label: 'Object Snap Settings…', fn: () => openSettingsTab(1) });
    menuAbove(ev.currentTarget, items);
  };
  /* workspaces: Drafting & Annotation (2D) / 3D Modeling, from the status bar gear or the title bar */
  function setWorkspace(ws, resetView) {
    S.workspace = UI.WORKSPACES[ws] ? ws : '2d';
    UI.setWorkspace($('#ribbonTabs'), $('#ribbonBody'), S.workspace);
    $('#navbar').classList.toggle('ws3d', S.workspace === '3d');
    const w = $('.workspace'); if (w && w.firstChild) w.firstChild.textContent = UI.WORKSPACES[S.workspace] + ' ';
    autosave();
    if (window.View3D && View3D.split) { if (S.workspace === '3d') View3D.solidView(); return; }      // several views: the one with the solid is worked in, the others stay as they are
    if (S.workspace === '3d' && window.View3D) {
      if (!View3D.active() || View3D.state.view === 'Top') {
        View3D.setView(View3D.VIEWS[View3D.WS_VIEW] ? View3D.WS_VIEW : (View3D.DEFAULT_VIEW || 'Right'), { fit: true, instant: true });
        if (View3D.state.style === '2D Wireframe') View3D.setStyle('Shaded with edges');
      }
    } else if (resetView && S.workspace === '2d' && window.View3D && View3D.active()) {
      View3D.setStyle('2D Wireframe');
      View3D.setView('Top', { instant: true });
    }
  }
  const wsItems = () => [...Object.entries(UI.WORKSPACES).map(([k, n]) => ({ label: `${(S.workspace || '2d') === k ? '✓' : ' '}  ${n}`, fn: () => { setWorkspace(k, true); log(`Workspace: ${n}`, 'muted'); } })), '-', { label: 'Drafting Settings…', fn: () => togglePalette('#dlgSettings', true) }];
  $('#wsBtn').onclick = (ev) => menuAbove(ev.currentTarget, wsItems());
  $('.workspace').onclick = (ev) => { const r = ev.currentTarget.getBoundingClientRect(); showMenu(ctxEl, wsItems(), r.left, r.bottom + 2); };
  setTimeout(() => setWorkspace(S.workspace || '2d', false), 0);

  /* ================================ Refresh helpers ================================ */
  function refreshSelectionUI() { updateProps(); refreshLayerDD(); refreshPropControls(); refreshLayoutTabs(); }
  function refreshAll() { docTick++; refreshLayers(); refreshSelectionUI(); syncStatus(); render(); if (window.CadoraUX) CadoraUX.refreshCountPalette(); }

  /* ================================ Files ================================ */
  function resetTo(nd, name) {
    if (cmd) cancelCommand();
    pushUndo(serialize());
    doc = normalizeDoc(nd);
    fileName = name;
    selection.clear(); refreshAll(); if (window.View3D && View3D.split) View3D.fitViews(); else zoomExtents(); autosave();
  }
  /* ================= Multiple drawings (file tabs) ================= */
  let tabSeq = 1, drawingSeq = 1;
  const tabs = [{ id: 1, doc: null, fileName: 'Drawing1', modified: false, undo: [], redo: [], view: null, space: { mode: 'model' }, path: null }];
  let activeTab = 0;
  function stashTab() {
    const t = tabs[activeTab];
    if (t) Object.assign(t, { doc, fileName, modified, undo: undoStack, redo: redoStack, view: { ...view }, space });
  }
  /* an empty drawing in the unit asked for, or in the one new drawings begin in */
  function freshDoc(kind) {
    const d = Units.setUp(normalizeDoc0(emptyDoc()), Units.KINDS[kind] ? kind : S.newUnit); if (Units.imperial(d)) d.layouts = ['Layout1', 'Layout2'].map((n) => newLayout(n, d)); return d;
  }
  function blankTab(kind) {
    drawingSeq++;
    while (tabs.some((t) => t.fileName === 'Drawing' + drawingSeq)) drawingSeq++;
    return { id: ++tabSeq, doc: freshDoc(kind), fileName: 'Drawing' + drawingSeq, modified: false, undo: [], redo: [], view: null, space: { mode: 'model' }, path: null };
  }
  function showTab(i) {
    if (cmd) cancelCommand();
    closeTextEditor(false, true);
    closeQuickDimEditor(false);
    autoDimIds.clear();
    activeTab = i;
    const t = tabs[i];
    doc = t.doc; fileName = t.fileName; undoStack = t.undo; redoStack = t.redo; space = t.space || { mode: 'model' };
    if (t.view) Object.assign(view, t.view);
    viewsFrom = performance.now() + 1500; for (const h of Object.values(viewHists.get(t) || {})) { clearTimeout(h.timer); h.cur = h.next = null; }
    syncUnits(); selection.clear(); styleVersion++;
    setModified(t.modified, true);
    syncMap(); refreshLayoutTabs(); refreshStyleControls(); refreshAll();
    if (window.View3D && View3D.split) { View3D.showDrawing(t); if (!t.view) t.view = { ...view }; }
    else if (!t.view) { zoomExtents(); t.view = { ...view }; }
    renderFileTabs();
    syncBlockBar();
  }
  const blockBar = document.createElement('div');
  blockBar.id = 'blockEditBar';
  blockBar.hidden = true;
  for (const [label, command] of [['Save Block', 'BSAVE'], ['Save Block As', 'BSAVEAS'], ['Close Block Editor', 'BCLOSE']]) {
    const b = document.createElement('button');
    b.className = 'btn' + (command === 'BCLOSE' ? ' primary' : '');
    b.textContent = label; b.dataset.cmd = command;
    blockBar.appendChild(b);
  }
  $('#viewport').appendChild(blockBar);
  function syncBlockBar() { blockBar.hidden = !blockEdit(); }
  function switchTab(i) { if (i === activeTab || !tabs[i]) return; ahead.length = 0; stashTab(); showTab(i); }
  /* switching tabs by hand: going from a changed Block Editor back to its drawing would show the old
     block there, so ask first, as BCLOSE does (Yes saves the block and keeps the editor open) */
  async function userSwitchTab(i) {
    if (i === activeTab || !tabs[i]) return;
    const be = blockEdit();
    if (be && modified && tabs[i].id === be.parentId) {
      const r = await askSave(`Save the changes to block "${be.name}" before going back to the drawing?`);
      if (r === 'cancel') return;
      if (r === 'yes' && !saveBlockEditor()) return;
    }
    switchTab(i);
  }
  function isBlankTab() {
    const t = tabs[activeTab];
    return !modified && !t.path && !doc.entities.length && doc.layouts.every((L) => !L.ents.some((e) => e.type !== 'vport'));
  }
  /* A viewport read from a file whose view window holds none of the model (a view that was never set, or one this reader
     could not place) would show an empty rectangle: such a viewport shows the whole model instead. A viewport that shows
     part of the model is left alone. */
  function fitBlankViewports(d) {
    const vps = [];
    for (const L of d.layouts || []) for (const e of L.ents || []) if (e.type === 'vport' && e.k > 0) vps.push(e);
    if (!vps.length || !d.entities.length) return;
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    const take = (b) => { if (b && isFinite(b.x1 + b.y1 + b.x2 + b.y2)) { x1 = Math.min(x1, b.x1); y1 = Math.min(y1, b.y1); x2 = Math.max(x2, b.x2); y2 = Math.max(y2, b.y2); } };
    for (const e of d.entities) { try { take(Ent.bbox(e, d.blocks)); } catch (err) { /* skip */ } }
    if (d.dxfRaw && d.dxfRaw.entities && window.DxfProxy) for (const e of DxfProxy.ents(d.dxfRaw.entities, d)) { try { take(Ent.bbox(e, d.blocks)); } catch (err) { /* skip */ } }
    if (!(x2 >= x1 && y2 >= y1)) return;
    for (const v of vps) {
      const hw = (v.x2 - v.x1) / 2 / v.k, hh = (v.y2 - v.y1) / 2 / v.k;
      if (v.cx + hw >= x1 && v.cx - hw <= x2 && v.cy + hh >= y1 && v.cy - hh <= y2) continue;
      v.cx = (x1 + x2) / 2; v.cy = (y1 + y2) / 2;
      v.k = Math.min((v.x2 - v.x1) / Math.max(1e-9, (x2 - x1) * 1.08), (v.y2 - v.y1) / Math.max(1e-9, (y2 - y1) * 1.08));
    }
  }
  function openInNewTab(nd, name, path, markModified) {
    const reuse = isBlankTab(); if (window.CadoraUX && CadoraUX.closeStartTab) CadoraUX.closeStartTab();
    stashTab();
    const t = { id: ++tabSeq, doc: normalizeDoc(nd), fileName: name, modified: !!markModified, undo: [], redo: [], view: null, space: { mode: 'model' }, path: path || null };
    Ent.sealDimPictures(t.doc);   // imported dimensions remember AutoCAD's picture of them as the file had it
    if (reuse) tabs[activeTab] = t; else { tabs.push(t); activeTab = tabs.length - 1; }
    showTab(activeTab);
    if (t.doc.dxfMeta) { fitBlankViewports(t.doc); refreshAll(); }   // a viewport of a file that looks at an empty place shows the model instead
  }
  async function closeTab(i) {
    stashTab();
    const t = tabs[i];
    if (!t) return;
    for (let child; (child = tabs.find((c) => c.blockEdit && c.blockEdit.parentId === t.id));) {
      await closeTab(tabs.indexOf(child));
      if (tabs.includes(child)) return;   // cancelled: keep the drawing open too
    }
    i = tabs.indexOf(t);
    if (i < 0) return;
    if (t.blockEdit) {
      if (i !== activeTab) switchTab(i);
      await closeBlockEditor();
      return;
    }
    if (t.modified) {
      /* AutoCAD style: Yes = save, No = discard, Cancel = keep the drawing open. */
      const r = await askSave(`"${t.fileName}" has changes.\n\nDo you want to save your changes?`);
      if (r === 'cancel') return;
      if (r === 'yes') {
        if (i !== activeTab) switchTab(i);
        const tab = tabs[i], ty = typeFor(tab);
        const saved = ty ? await writeAs(ty, fileName, window.WebCADDesktop ? tab.path : null) : await saveAsDialog();
        if (!saved) return; // save cancelled or failed: keep the drawing open
        stashTab();
      }
    }
    stashTab();
    if (window.WebCADDesktop) window.WebCADDesktop.discardBackup(t.id);
    i = tabs.indexOf(t);
    if (i < 0) return;
    tabs.splice(i, 1);
    if (!tabs.length) tabs.push(blankTab());
    let n = activeTab;
    if (i < activeTab) n = activeTab - 1; else if (i === activeTab) n = Math.min(i, tabs.length - 1);
    /* Closing a background tab leaves the active drawing untouched. Re-running showTab would
       reload it and clear the user's selection, so only the tab strip changes in that case. */
    if (i === activeTab || n !== activeTab) showTab(n); else renderFileTabs();
  }
  function renderFileTabs() {
    const box = $('#fileTabs');
    if (!box) return;
    const startBtn = '<div class="ftab start" id="startTabBtn" title="Start Tab — Templates & Recent Drawings"><svg class="ico" viewBox="0 0 20 20"><path d="M3 9.5L10 3l7 6.5V17h-5v-4.5H8V17H3z"/></svg><span>Start</span></div>';
    box.innerHTML = startBtn + tabs.map((t, i) => {
      const name = i === activeTab ? fileName : t.fileName, mod = i === activeTab ? modified : t.modified;
      return `<div class="ftab ${i === activeTab ? 'active' : ''}" data-i="${i}" title="${esc(t.path || name)}"><svg class="ico" viewBox="0 0 20 20"><path d="M5 2h7l4 4v12H5z"/><path d="M12 2v4h4"/></svg><span>${esc(name)}${mod ? '*' : ''}</span><button class="ftclose" data-close="${i}" title="Close">×</button></div>`;
    }).join('') + '<button id="fileTabNew" title="New drawing (Ctrl+N)">+</button>';
  }
  document.addEventListener('click', (ev) => {
    const box = ev.target.closest('#fileTabs');
    if (!box) return;
    if (ev.target.closest('#startTabBtn')) { if (window.CadoraUX) CadoraUX.openStartTab(); return; }
    const c = ev.target.closest('[data-close]');
    if (c) { closeTab(+c.dataset.close); return; }
    if (ev.target.closest('#fileTabNew')) { if (window.CadoraUX) CadoraUX.closeStartTab(); newDrawing(); return; }
    const t = ev.target.closest('.ftab[data-i]');
    if (t) { if (window.CadoraUX) CadoraUX.closeStartTab(); userSwitchTab(+t.dataset.i); }
  });
  document.addEventListener('auxclick', (ev) => { const t = ev.target.closest && ev.target.closest('#fileTabs .ftab'); if (t && ev.button === 1) closeTab(+t.dataset.i); });
  /* ================= Block editor (BEDIT / BSAVE / BCLOSE) ================= */
  const blockEdit = () => tabs[activeTab] && tabs[activeTab].blockEdit;
  const req = (type, prompt, o = {}) => ({ type, prompt, ...o });
  function openBlockEditor(name) {
    const def = doc.blocks[name] || { base: P(0, 0), ents: [] };
    stashTab();
    const parent = tabs[activeTab];
    const nd = normalizeDoc(JSON.parse(JSON.stringify({ ...doc, entities: [], layouts: undefined, constraints: [], params: [], nextId: 1 })));
    for (const e of def.ents) nd.entities.push({ ...Ent.clone(e), id: nd.nextId++ });
    const t = { id: ++tabSeq, doc: nd, fileName: `Block Editor – ${name}`, modified: false, undo: [], redo: [], view: null, space: { mode: 'model' }, path: null,
      blockEdit: { parentId: parent.id, name, base: { ...(def.base || P(0, 0)) }, dyn: dynIds(def.dyn, (i) => i + 1) } };
    tabs.push(t);
    showTab(tabs.length - 1);
    /* the banner and the Save / Close buttons cover the top of the drawing area, the command line its
       bottom: zoom out a little so no edge of the block is under them */
    if (nd.entities.length) { zoomAt(W / 2, H / 2 + 20, 0.82); t.view = { ...view }; }
    log(`Editing block "${name}" (${def.ents.length} objects). Draw or modify objects, then BSAVE to update every reference, BCLOSE to finish. BASE moves the base point.`, 'echo');
  }
  /* dynamic-block parameters refer to block objects by index; in the Block Editor they use the editor's ids (index + 1) */
  function dynIds(dyn, f) {
    if (!dyn) return null;
    const d = JSON.parse(JSON.stringify(dyn)), m = (a) => a && a.map(f).filter((v) => v != null);
    for (const pr of d.params || []) { if (pr.sel) pr.sel = m(pr.sel); if (pr.states) for (const k of Object.keys(pr.states)) pr.states[k] = m(pr.states[k]); }
    return d;
  }
  function saveBlockEditor() {
    const be = blockEdit(); if (!be) { log('BSAVE works in the Block Editor (BEDIT).'); return false; }
    const pi = tabs.findIndex((t) => t.id === be.parentId);
    if (pi < 0) { log('The drawing that owns this block was closed.', 'err'); return false; }
    const ents2 = doc.entities.map((e) => { const c = Ent.clone(e); delete c.id; return c; });
    if (ents2.some((e) => Ent.usesBlock(e, be.name))) { log('A block cannot contain a reference to itself.', 'err'); return false; }
    stashTab();
    const pt = tabs[pi], pdoc = pt.doc;
    const pSnap = JSON.stringify(pdoc);
    UndoList.push(pt.undo, pSnap); pt.redo = []; UndoList.trim(pt.undo, UNDO_MAX_ENTRIES, UNDO_MAX_CHARS);
    pdoc.blocks = { ...pdoc.blocks };
    /* new blocks, and blocks changed in a Block Editor opened from this one (a title block inside a
       border block), go to the parent too; otherwise the parent keeps its old copy of the nested block */
    const changed = be.changed || {};
    for (const [n, d] of Object.entries(doc.blocks)) if (n !== be.name && (!pdoc.blocks[n] || changed[n])) pdoc.blocks[n] = JSON.parse(JSON.stringify(d));
    if (pt.blockEdit) pt.blockEdit.changed = { ...(pt.blockEdit.changed || {}), ...changed, [be.name]: true };
    pdoc.blocks[be.name] = { ...(pdoc.blocks[be.name] || {}), base: { ...be.base }, ents: ents2 };
    const idx = new Map(doc.entities.map((e, i) => [e.id, i]));
    const dyn = be.dyn && be.dyn.params && be.dyn.params.length ? dynIds(be.dyn, (id) => (idx.has(id) ? idx.get(id) : null)) : null;
    if (dyn) pdoc.blocks[be.name].dyn = dyn; else delete pdoc.blocks[be.name].dyn;
    pt.modified = true; pt.revision = (pt.revision || 0) + 1;
    setModified(false);
    autosave(JSON.stringify(pdoc));
    log(`Block "${be.name}" saved (${ents2.length} objects). All references are updated.`);
    return true;
  }
  async function closeBlockEditor() {
    const be = blockEdit(); if (!be) { log('BCLOSE works in the Block Editor (BEDIT).'); return; }
    if (modified) {
      const r = await askSave(`Save the changes to block "${be.name}"?`);
      if (r === 'cancel') return;
      if (r === 'yes' && !saveBlockEditor()) return;
    }
    const i = activeTab, pi = tabs.findIndex((t) => t.id === be.parentId);
    tabs.splice(i, 1);
    if (!tabs.length) tabs.push(blankTab());
    showTab(pi >= 0 ? (pi > i ? pi - 1 : pi) : Math.min(i, tabs.length - 1));
    styleVersion++; render();
  }
  /* *U12 etc: the anonymous copies AutoCAD makes of edited dynamic blocks */
  const isUserAnon = (n) => /^\*U/i.test(n);
  /* a block name as typed: exact, then any letter case, then without surrounding spaces */
  function findBlockName(s) {
    const names = Object.keys(doc.blocks), u = String(s).toUpperCase(), t = u.trim();
    return names.find((n) => n === s) || names.find((n) => n.toUpperCase() === u) || names.find((n) => n.toUpperCase().trim() === t) || null;
  }
  function* BEDIT(api, preset, exact) {
    let name = exact != null && doc.blocks[exact] ? exact : preset ? findBlockName(preset) : null;
    if (!name) {
      const sel = [...selection].map(byId).find((e) => e && e.type === 'insert');
      const def = sel ? sel.name : '';
      const r = yield req('string', `Enter block name to edit or create, or press Enter to pick a block reference${def ? ` <${def}>` : ''}`, { default: '' });
      name = (typeof r === 'string' ? r : '').trim();
      if (!name && def) name = def;
      if (!name) {
        const p = yield req('entity', 'Select a block reference');
        const e = p && p.id && byId(p.id);
        if (!e || e.type !== 'insert') { log('That is not a block reference.'); return; }
        name = e.name;
      }
      const hit = findBlockName(name);
      if (hit) name = hit;
      else if (!/^[^<>/\\":;?*|=`,]{1,255}$/.test(name)) { log('Invalid block name.'); return; }
    }
    if (name.startsWith('*') && !isUserAnon(name)) { log('Dimension, table and hatch blocks cannot be edited in the Block Editor.'); return; }
    setTimeout(() => openBlockEditor(name), 0);
  }
  /* open the Block Editor on this exact block name (double-click, right-click menu): the name is not
     passed through the command line, where letter case, spaces and ':' would change it */
  function editBlock(name) {
    lastCmd = 'BEDIT';
    runGen('BEDIT', BEDIT(api, null, name));
  }
  function* BASECMD() {
    const be = blockEdit();
    const p = yield req('point', `Specify base point <${Ent.fmt(be ? be.base.x : doc.base ? doc.base.x : 0)},${Ent.fmt(be ? be.base.y : doc.base ? doc.base.y : 0)}>`);
    if (!isPtObj(p)) return;
    if (be) { be.base = P(p.x, p.y); markDirty(); log('Block base point changed. BSAVE to keep it.'); }
    else { doc.base = P(p.x, p.y); markDirty(); }
  }
  function* LAYERP() {
    const curLayers = JSON.stringify(doc.layers);
    for (const state of UndoList.states(undoStack)) {
      try {
        const snap = JSON.parse(state);
        if (JSON.stringify(snap.layers) !== curLayers || snap.currentLayer !== doc.currentLayer) {
          doc.layers = snap.layers;
          doc.currentLayer = snap.currentLayer || '0';
          markDirty();
          refreshAll();
          log('Previous layer settings restored.');
          return;
        }
      } catch (e) { /* ignore malformed snapshot */ }
    }
    log('No previous layer settings to restore.');
  }
  const isPtObj = (p) => p && typeof p.x === 'number';
  Object.assign(Commands.defs, {
    BEDIT: [BEDIT, 'Opens a block definition in the Block Editor'],
    BSAVE: [function* () { saveBlockEditor(); }, 'Saves the block being edited (Block Editor)'],
    BCLOSE: [function* () { setTimeout(closeBlockEditor, 0); }, 'Closes the Block Editor'],
    BASE: [BASECMD, 'Sets the insertion base point of the drawing or of the block being edited'],
    LAYERP: [LAYERP, 'Restores the previous layer settings'],
  });
  Object.assign(Commands.aliases, { BE: 'BEDIT' });
  /* BSAVEAS: save the block being edited under a new name (AutoCAD Block Editor). */
  function* BSAVEAS() {
    const be = blockEdit(); if (!be) { log('BSAVEAS works in the Block Editor (BEDIT).'); return; }
    const r = yield req('string', `Enter new block name <${be.name}COPY>`, { default: be.name + 'COPY' });
    let nm = (typeof r === 'string' ? r : '').trim() || (be.name + 'COPY');
    if (!/^[^<>/\\":;?*|=`,]{1,255}$/.test(nm) || nm.startsWith('*')) { log('Invalid block name.', 'err'); return; }
    const pi = tabs.findIndex((t) => t.id === be.parentId);
    if (pi < 0) { log('The drawing that owns this block was closed.', 'err'); return; }
    const pt = tabs[pi];
    const hit = Object.keys(pt.doc.blocks || {}).find((n) => n.toUpperCase() === nm.toUpperCase());
    if (hit && hit !== be.name) {
      const k = yield req('keyword', `Block "${hit}" already exists. Redefine it? <No>`, { options: ['Yes', 'No'] });
      if (!((k && k.option) === 'Yes')) { log('BSAVEAS cancelled.'); return; }
    }
    if (!saveBlockEditor()) return;
    pt.doc.blocks = { ...pt.doc.blocks };
    pt.doc.blocks[hit || nm] = JSON.parse(JSON.stringify(pt.doc.blocks[be.name]));
    be.name = hit || nm;
    const et = tabs[activeTab];
    if (et) et.fileName = `Block Editor \u2013 ${be.name}`;
    fileName = et ? et.fileName : fileName;
    renderFileTabs(); render();
    log(`Block saved as "${be.name}". All commands now edit that definition; references to "${hit || nm}" use it.`);
  }
  /* BTESTBLOCK: save the edited block, return to the drawing and insert a test reference. */
  function* BTESTBLOCK() {
    const be = blockEdit(); if (!be) { log('BTESTBLOCK works in the Block Editor (BEDIT).'); return; }
    const p = yield req('point', 'Specify test insertion point (block-editor coordinates)');
    if (!p || typeof p.x !== 'number') return;
    const name = be.name, at = P(p.x, p.y);
    if (!saveBlockEditor()) return;
    setTimeout(async () => {
      await closeBlockEditor();
      addEntity({ type: 'insert', name, x: at.x, y: at.y, sx: 1, sy: 1, rot: 0 });
      markDirty(); render();
      log(`Test reference of "${name}" inserted.`);
    }, 0);
  }
  Object.assign(Commands.defs, {
    BSAVEAS: [BSAVEAS, 'Saves the block being edited under a new name (Block Editor)'],
    BTESTBLOCK: [BTESTBLOCK, 'Tests the block being edited by inserting a reference (Block Editor)'],
  });
  function drawBlockEditorFrame() {
    const be = blockEdit(); if (!be) return;
    const s = w2s(be.base);
    ctx.save();
    ctx.strokeStyle = '#4fc3f7'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(s.x - 10, s.y); ctx.lineTo(s.x + 10, s.y); ctx.moveTo(s.x, s.y - 10); ctx.lineTo(s.x, s.y + 10); ctx.stroke();
    ctx.beginPath(); ctx.arc(s.x, s.y, 5, 0, G.TAU); ctx.stroke();
    ctx.font = '11px "Segoe UI", Arial, sans-serif'; ctx.fillStyle = '#4fc3f7'; ctx.fillText('Base point', s.x + 9, s.y - 9);
    const msg = `BLOCK EDITOR: ${be.name}   —   BSAVE saves   ·   BCLOSE closes   ·   BASE moves the base point`;
    ctx.font = '12px "Segoe UI", Arial, sans-serif';
    const w = ctx.measureText(msg).width + 24;
    ctx.fillStyle = 'rgba(20,60,90,.92)'; ctx.fillRect((W - w) / 2, 6, w, 24);
    ctx.fillStyle = '#e8f6ff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(msg, W / 2, 18.5);
    ctx.restore();
  }

  function newDrawing(kind) {
    autoDimIds.clear();
    stashTab();
    tabs.push(blankTab(kind));
    showTab(tabs.length - 1);
    log(`New drawing: ${fileName}, in ${Units.KINDS[Units.kindOf(doc)].name.toLowerCase()}.`);
  }
  /* ================= Save As with AutoCAD file types ================= */
  const SAVE_TYPES = [
    { id: 'dwg2018', label: 'DWG 2018 Drawing (*.dwg)', ext: 'dwg', ver: 'AC1032' },
    { id: 'dwg2013', label: 'DWG 2013 Drawing (*.dwg)', ext: 'dwg', ver: 'AC1027' },
    { id: 'dwg2010', label: 'DWG 2010 Drawing (*.dwg)', ext: 'dwg', ver: 'AC1024' },
    { id: 'dwg2007', label: 'DWG 2007 Drawing (*.dwg)', ext: 'dwg', ver: 'AC1021' },
    { id: 'dwg2004', label: 'DWG 2004 Drawing (*.dwg)', ext: 'dwg', ver: 'AC1018' },
    { id: 'dwg2000', label: 'DWG 2000 Drawing (*.dwg)', ext: 'dwg', ver: 'AC1015' },
    { id: 'dxf2018', label: 'DXF 2018 (*.dxf)', ext: 'dxf', ver: 'AC1032' },
    { id: 'dxf2013', label: 'DXF 2013 (*.dxf)', ext: 'dxf', ver: 'AC1027' },
    { id: 'dxf2010', label: 'DXF 2010 (*.dxf)', ext: 'dxf', ver: 'AC1024' },
    { id: 'dxf2007', label: 'DXF 2007 (*.dxf)', ext: 'dxf', ver: 'AC1021' },
    { id: 'dxf2004', label: 'DXF 2004 (*.dxf)', ext: 'dxf', ver: 'AC1018' },
    { id: 'dxf2000', label: 'DXF 2000 (*.dxf)', ext: 'dxf', ver: '2000' },
    { id: 'dxf12', label: 'DXF R12 (*.dxf)', ext: 'dxf', ver: 'R12' },
    { id: 'wcad', label: 'Cadora Drawing (*.wcad.json) — keeps constraints and exact 3D', ext: 'json' },
  ];
  const typeFor = (tab) => SAVE_TYPES.find((t) => t.id === tab.saveFmt)
    || (tab.path && { dwg: SAVE_TYPES[0], dxf: SAVE_TYPES.find((t) => t.id === 'dxf2000'), json: SAVE_TYPES[SAVE_TYPES.length - 1] }[(tab.path.match(/\.([a-z]+)$/i) || [])[1]?.toLowerCase()]) || null;
  async function contentFor(t) {
    if (t.ext === 'json') return JSON.stringify({ app: 'WebCAD', version: 3, ...doc });
    const dxf = IO.toDXF2000(doc, t.ver);
    if (t.ext === 'dwg') return DWG.fromDXF(dxf, t.ver);
    if (t.ver === '2000') return dxf;
    if (t.ver === 'R12') return IO.toDXF(doc);
    return DWG.dxfAs(dxf, t.ver);
  }
  const bytesToB64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  /* write the drawing in format t; path null asks where (desktop) */
  async function writeAs(t, name, path) {
    const suggested = name + (t.ext === 'json' ? '.wcad.json' : '.' + t.ext);
    const tab = tabs[activeTab], revision = tab.revision, source = doc;
    if (tab.saving) { log('Save already in progress.', 'muted'); return false; }
    tab.saving = true;
    try {
      let shown = suggested, savedName = name;
      if (window.__TAURI__ && window.WebCADDesktop) {
        const inv = window.__TAURI__.core.invoke;
        let p;
        if (t.ext === 'dwg') {
          const dxf = IO.toDXF2000(doc, t.ver);
          const bytes = await DWG.fromDXF(dxf, t.ver || 'AC1032');
          p = await inv('save_dwg', { path, suggested, dxf, bytesB64: bytesToB64(bytes) });
        } else if (t.ext === 'json') {
          p = await inv('save_text', { path, suggested, ext: 'json', content: JSON.stringify({ app: 'WebCAD', version: 3, ...doc }) });
        } else {
          const dxf = IO.toDXF2000(doc, t.ver);
          const content = t.ver === '2000' ? dxf : (t.ver === 'R12' ? IO.toDXF(doc) : await DWG.dxfAs(dxf, t.ver));
          p = await inv('save_text', { path, suggested, ext: t.ext, content });
        }
        if (!p) return false;
        if (!tabs.includes(tab)) return false;
        if (tabs.some((x) => x !== tab && x.path === p)) log(`${p} is also open in another window here, with its older content. Close that window without saving.`, 'err');
        tab.path = p; shown = p;
        savedName = String(p).split(/[\\/]/).pop().replace(/\.(wcad\.json|json|dxf|dwg)$/i, '');
      } else {
        const content = await contentFor(t);
        IO.download(suggested, t.ext === 'dwg' ? new Blob([content], { type: 'application/acad' }) : content, t.ext === 'json' ? 'application/json' : 'application/dxf');
      }
      if (!tabs.includes(tab)) return false;
      tab.fileName = savedName;
      if (tabs[activeTab] === tab) fileName = savedName;
      tab.saveFmt = t.id; S.saveFormat = t.id;
      // Only the serialized revision belongs to this completed write.
      if (tab.revision !== revision) {
        renderFileTabs();
        log('Saved an earlier revision. Save again to include the latest edits.', 'muted');
        return false;
      }
      tab.modified = false;
      if (tabs[activeTab] === tab) { setModified(false); autosave(); }
      else {
        renderFileTabs();
        if (window.WebCADDesktop) window.WebCADDesktop.setDirty(tabs.some(x => x.modified));
      }
      if (window.WebCADDesktop) window.WebCADDesktop.discardBackup(tab.id);
      log(`Saved ${shown} (${t.label.replace(/ \(\*.*$/, '')}).`);
      const extras = (source.constraints && source.constraints.length) || source.entities.some((e) => e.type === 'solid' && e.brep);
      if (t.ext !== 'json' && extras) log('Constraints and exact 3D geometry are kept only in the Cadora format; save a .wcad.json copy too if you need them.', 'muted');
      return true;
    } catch (err) { console.error(err); log('Save failed: ' + (err.message || err), 'err'); return false; }
    finally { tab.saving = false; }
  }
  function saveAsDialog() {
    if (cmd) cancelCommand();
    // in the Block Editor the thing being saved is the block, as in AutoCAD
    if (blockEdit()) { startCommand('BSAVEAS'); return Promise.resolve(false); }
    const tab = tabs[activeTab];
    const wrap = document.createElement('div');
    wrap.className = 'askbox-wrap';
    wrap.innerHTML = `<div class="askbox saveas"><div class="askbox-title">Save Drawing As</div>
      <label class="sa-row"><span>File name:</span><input data-n spellcheck="false"></label>
      <label class="sa-row"><span>Files of type:</span><select data-t>${SAVE_TYPES.map((o) => `<option value="${o.id}">${esc(o.label)}</option>`).join('')}</select></label>
      <div class="askbox-btns"><button class="btn primary" data-ok>Save</button><button class="btn" data-cancel>Cancel</button></div></div>`;
    const inp = wrap.querySelector('[data-n]'), selT = wrap.querySelector('[data-t]');
    inp.value = fileName; selT.value = (typeFor(tab) || SAVE_TYPES.find((t) => t.id === S.saveFormat) || SAVE_TYPES[0]).id;
    document.body.appendChild(wrap);
    return new Promise((resolve) => {
      const close = (v) => { wrap.remove(); cmdInput.focus(); resolve(!!v); };
      const ok = async () => {
        const t = SAVE_TYPES.find((x) => x.id === selT.value), name = inp.value.trim().replace(/\.(wcad\.json|json|dxf|dwg)$/i, '').replace(/[\\/:*?"<>|]/g, '_');
        if (!name) return;
        wrap.remove();
        const saved = await writeAs(t, name, null);
        cmdInput.focus();
        resolve(saved);
      };
      wrap.querySelector('[data-ok]').onclick = ok;
      wrap.querySelector('[data-cancel]').onclick = () => close(false);
      wrap.addEventListener('keydown', (ev) => { ev.stopPropagation(); if (ev.key === 'Enter') ok(); if (ev.key === 'Escape') close(false); });
      setTimeout(() => { inp.focus(); inp.select(); }, 0);
    });
  }
  /* Used when the desktop window is closed with "save": block editors first (saving a block marks its
     drawing as changed), then every changed drawing. False = something was not saved, stay open. */
  async function saveAll() {
    if (cmd) cancelCommand();
    for (const t of tabs.filter((x) => x.blockEdit && x.modified)) {
      switchTab(tabs.indexOf(t));
      if (!saveBlockEditor()) return false;
    }
    stashTab();
    for (const t of tabs.filter((x) => !x.blockEdit && x.modified)) {
      switchTab(tabs.indexOf(t));
      const ty = typeFor(t);
      if (!(ty ? await writeAs(ty, fileName, window.WebCADDesktop ? t.path : null) : await saveAsDialog())) return false;
      stashTab();
    }
    stashTab();
    return !tabs.some(t => t.modified || t.saving);
  }
  /* SAVE / QSAVE / Ctrl+S: save in the drawing's format, or ask the first time (like AutoCAD) */
  function quickSave() {
    if (blockEdit()) { if (cmd) cancelCommand(); saveBlockEditor(); return; }
    const tab = tabs[activeTab], t = typeFor(tab);
    if (!t) { saveAsDialog(); return; }
    writeAs(t, fileName, window.WebCADDesktop ? tab.path : null);
  }
  function exportDXF() { const n = fileName; IO.deliver(`${n}.dxf`, IO.toDXF2000(doc), 'application/dxf', () => log(`Exported ${n}.dxf (DXF 2000).`)); }   // export is a copy: keep the modified flag so the close prompt still works
  function exportDXF12() { const n = fileName; IO.deliver(`${n}-r12.dxf`, IO.toDXF(doc), 'application/dxf', () => log(`Exported ${n}-r12.dxf (DXF R12, maximum compatibility).`)); }
  /* ---------- flattened, colour-resolved list for plotting ---------- */
  function plotItems(list) {
    const out = [];
    const push = (e) => {
      const l = layerOf(e.layer);
      if (l.visible === false || l.frozen || l.plot === false) return;
      if (e.type === 'insert') { for (const k of Ent.children(e)) push(k); return; }
      if (e.type === 'dim' && e._pic) { const pic = Ent.dimPicture(e); if (pic) { push(pic); return; } }   // AutoCAD's own picture of an unchanged imported dimension
      if (e._refHidden) return;
      const it = { e, color: colorOf(e), lt: ltOf(e), lw: lwOf(e), aci: colorIdx(e) };
      if (e.type === 'image') it.img = imageData(e.src);
      out.push(it);
    };
    (list || doc.entities).forEach(push);
    return out;
  }
  /* millimetres on the paper for one drawing unit */
  const scaleValue = (o) => Units.mm(doc) * (o.scale === 'custom' ? 1 / Math.max(1e-9, +o.custom || 1) : Units.scale(o.scale) || 1);
  const plotRatio = (k) => Units.scaleName(k / Units.mm(doc), doc);
  /* PLOTSTAMP: drawing name, sheet, paper and date; empty when the stamp is off */
  function plotStamp(o, sheet, paper) {
    return o.stamp ? `${fileName}  |  ${sheet}  |  ${paper}  |  ${new Date().toISOString().slice(0, 10)}` : '';
  }
  function plotGeom(o) {
    if (space.mode !== 'model') return layoutGeom(curLayout(), o);
    let [pw, ph] = IO.PAPERS[o.paper] || IO.PAPERS['ISO A4'];
    if (o.orient === 'portrait') [pw, ph] = [Math.min(pw, ph), Math.max(pw, ph)]; else [pw, ph] = [Math.max(pw, ph), Math.min(pw, ph)];
    const margin = 5;
    let area;
    if (o.area === 'display') area = api.viewRect();
    else if (o.area === 'window' && o.window) area = o.window;
    else area = extents() || { x1: 0, y1: 0, x2: 100, y2: 100 };
    const aw = Math.max(area.x2 - area.x1, 1e-9), ah = Math.max(area.y2 - area.y1, 1e-9);
    const k = o.fit ? Math.min((pw - 2 * margin) / aw, (ph - 2 * margin) / ah) : scaleValue(o);
    const ox = o.center ? (pw - aw * k) / 2 : margin, oy = o.center ? (ph - ah * k) / 2 : margin;
    return { area, k, ox, oy, pw, ph, clip: { x1: margin, y1: margin, x2: pw - margin, y2: ph - margin }, mono: o.mono, plotLw: o.plotLw, ltScale: S.ltScale, ctb: window.CadoraPlus5 ? CadoraPlus5.resolvePlotStyle(o.ctb) : null, stamp: plotStamp(o, 'Model', o.paper) };
  }
  function exportSVG() {
    const e = extents();
    if (!e) { log('Nothing to export.', 'err'); return; }
    const m = 5, aw = e.x2 - e.x1, ah = e.y2 - e.y1;
    const k = Units.mm(doc), geom = { area: e, k, ox: m, oy: m, pw: aw * k + 2 * m, ph: ah * k + 2 * m, clip: { x1: 0, y1: 0, x2: aw * k + 2 * m, y2: ah * k + 2 * m }, mono: false, plotLw: true, ltScale: S.ltScale };
    const say = `Exported ${fileName}.svg (real size: 1 ${Units.of()} = ${k} mm).`; IO.deliver(`${fileName}.svg`, IO.toSVG(plotItems(), geom), 'image/svg+xml', () => log(say));
  }
  function exportPDF() {
    if (!doc.entities.length && space.mode === 'model') { log('Nothing to plot.', 'err'); return; }
    const geom = plotGeom(S.plot);
    const say = `Saved ${fileName}.pdf — ${S.plot.paper} ${S.plot.orient}, scale ${space.mode !== 'model' ? '1:1' : S.plot.fit ? `fit (${plotRatio(geom.k)})` : S.plot.scale === 'custom' ? plotRatio(geom.k) : S.plot.scale}.`;
    IO.deliver(`${fileName}.pdf`, IO.toPDF(currentPlotItems(), geom, fileName), 'application/pdf', () => log(say));
  }
  /* pieces of the model, each on a page of its own: [{ x1, y1, x2, y2 }], in black */
  function areasPDF(areas, name, ids) {
    const own = ids ? doc.entities.filter((e) => ids.has(e.id)) : doc.entities, pages = areas.map((a) => { const geom = { ...plotGeom({ ...S.plot, paper: 'ISO A3', orient: a.x2 - a.x1 < a.y2 - a.y1 ? 'portrait' : 'landscape', area: 'window', window: a, fit: true, center: true, mono: true, plotLw: true }) }; return { items: plotItems(own.filter((e) => { const b = Ent.bbox(e); return b && b.x1 < a.x2 && b.x2 > a.x1 && b.y1 < a.y2 && b.y2 > a.y1; })), geom }; });
    IO.deliver(`${name}.pdf`, IO.toPDFPages(pages, name), 'application/pdf', () => log(`Saved ${name}.pdf: ${pages.length} page(s), fitted to A3, not to scale.`));
  }
  /* the 3D view, or all views when there are several, as a picture: the drawing with its texts, without grid, UCS icon, cursor, frames and view names */
  async function picture3D() {
    const keep = { grid: S.grid, ucsIcon: S.ucsIcon }, src = $('#cv3d'), out = document.createElement('canvas'), sel = [...selection];
    selection.clear(); Object.assign(S, { grid: false, ucsIcon: false });
    try { draw(); out.width = src.width; out.height = src.height; out.getContext('2d').drawImage(src, 0, 0); } finally { Object.assign(S, keep); sel.forEach((id) => selection.add(id)); render(); }
    const g = out.getContext('2d'), box = src.getBoundingClientRect(), k = src.width / Math.max(1, box.width);
    for (const svg of document.querySelectorAll('#viewport svg.dim3d')) {
      const r = svg.parentElement.getBoundingClientRect(); if (!svg.firstChild || !r.width) continue;
      const c = svg.cloneNode(true); c.removeAttribute('style'); c.setAttribute('width', r.width * k); c.setAttribute('height', r.height * k); c.setAttribute('viewBox', `0 0 ${r.width} ${r.height}`);
      const im = new Image(); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(c));
      try { await im.decode(); g.drawImage(im, (r.left - box.left) * k, (r.top - box.top) * k); } catch (e) { log('Some texts could not be drawn into the picture.', 'err'); }
    }
    return out;
  }
  async function export3D(ext, type) { const c = await picture3D(); c.toBlob((b) => IO.deliver(`${fileName}.${ext}`, b, type, () => log(`Exported ${fileName}.${ext} (current view).`)), type, 0.92); }
  function exportPNG() {
    if (in3D()) return export3D('png', 'image/png');
    exportMode = true; draw();
    canvas.toBlob((b) => { exportMode = false; render(); IO.deliver(`${fileName}.png`, b, 'image/png', () => log(`Exported ${fileName}.png (current view).`)); });
  }
  function exportJPG() {
    if (in3D()) return export3D('jpg', 'image/jpeg');
    exportMode = true; draw();
    canvas.toBlob((b) => { exportMode = false; render(); IO.deliver(`${fileName}.jpg`, b, 'image/jpeg', () => log(`Exported ${fileName}.jpg (current view).`)); }, 'image/jpeg', 0.92);
  }

  /* ---------- Plot dialog ---------- */
  const plotScales = () => [...Units.scales(doc), 'custom'];
  function openPlotDialog() {
    if (!doc.entities.length && space.mode === 'model') { log('Nothing to plot.', 'err'); return; }
    const o = S.plot;
    $$('#dlgPlot .model-only').forEach((el) => { el.hidden = space.mode !== 'model'; });
    if (space.mode !== 'model') { const L = curLayout(); o.paper = L.paper; o.orient = L.orient; }
    $('#dlgPlot .pal-head span').textContent = 'Plot — ' + (space.mode === 'model' ? 'Model' : curLayout().name);
    $('#plPaper').innerHTML = Object.keys(IO.PAPERS).map((p) => `<option ${p === o.paper ? 'selected' : ''}>${p}</option>`).join('');
    if (!plotScales().includes(o.scale)) o.scale = '1:1';
    $('#plScale').innerHTML = plotScales().map((s) => `<option value="${esc(s)}" ${s === o.scale ? 'selected' : ''}>${s === 'custom' ? 'Other…' : esc(s)}</option>`).join('');
    $('#plArea').value = o.area; $('#plFit').checked = o.fit; $('#plCustom').value = o.custom; $('#plCenter').checked = o.center;
    $('#plMono').checked = o.mono; $('#plLw').checked = o.plotLw;
    if ($('#plCtb') && window.CadoraPlus5) $('#plCtb').innerHTML = CadoraPlus5.plotStyleNames().map((n) => `<option value="${esc(n === 'None' ? '' : n)}" ${(o.ctb || '') === (n === 'None' ? '' : n) ? 'selected' : ''}>${esc(n)}</option>`).join('');
    $$('input[name=plOrient]').forEach((r) => { r.checked = r.value === o.orient; });
    $('#plPrinter').value = o.printer || 'pdf';
    $('#plUnit').innerHTML = Object.entries(Units.NAME).map(([u, n]) => `<option value="${u}" ${u === Units.of() ? 'selected' : ''}>${n}</option>`).join('');
    togglePalette('#dlgPlot', true);
    updatePlotDialog();
  }
  function readPlotDialog() {
    const o = S.plot;
    o.paper = $('#plPaper').value; o.area = $('#plArea').value; o.fit = $('#plFit').checked; o.scale = $('#plScale').value;
    { const v = $('#plCustom').value, k = Units.scale(v); o.custom = k ? 1 / k : Math.abs(Units.parse(v)) || 1; } { const u = $('#plUnit').value; if (space.mode === 'model' && u !== Units.of()) recordChange(() => { doc.units = u; }); } o.center = $('#plCenter').checked; o.mono = $('#plMono').checked; o.plotLw = $('#plLw').checked; if ($('#plCtb')) o.ctb = $('#plCtb').value;
    o.orient = ($$('input[name=plOrient]').find((r) => r.checked) || { value: 'landscape' }).value;
    o.gray = $('#plGray').checked; o.printer = $('#plPrinter').value;
    if (space.mode !== 'model') { const L = curLayout(); if (L.paper !== o.paper || L.orient !== o.orient) { L.paper = o.paper; L.orient = o.orient; L.view = null; } }
  }
  function updatePlotDialog() {
    readPlotDialog();
    const o = S.plot;
    $('#plScale').disabled = o.fit;
    $('#plCustomRow').hidden = o.fit || o.scale !== 'custom';
    $('#plWinBtn').hidden = o.area !== 'window';
    const sys = o.printer === 'system';
    $('#plPrint').classList.toggle('primary', sys); $('#plPdf').classList.toggle('primary', !sys);
    $('#plPrinterHint').textContent = sys ? 'Print… opens your computer\'s print window — pick any installed printer there. Set scale to 100% / Actual size.' : 'Save PDF writes a vector PDF at the exact plot scale.';
    const geom = plotGeom(o);
    $('#plInfo').textContent = `Paper ${geom.pw.toFixed(0)} × ${geom.ph.toFixed(0)} mm · scale ${space.mode !== 'model' ? '1:1' : o.fit ? plotRatio(geom.k) + ' (fit)' : o.scale === 'custom' ? plotRatio(geom.k) : o.scale} · plotted size ${((geom.area.x2 - geom.area.x1) * geom.k).toFixed(1)} × ${((geom.area.y2 - geom.area.y1) * geom.k).toFixed(1)} mm`;
    // preview
    const cv = $('#plotPreview'), pc = cv.getContext('2d');
    const dpr = window.devicePixelRatio || 1, cw = cv.clientWidth, ch = cv.clientHeight;
    cv.width = cw * dpr; cv.height = ch * dpr;
    pc.setTransform(dpr, 0, 0, dpr, 0, 0);
    pc.fillStyle = '#5a6372'; pc.fillRect(0, 0, cw, ch);
    const s = Math.min((cw - 24) / geom.pw, (ch - 24) / geom.ph);
    const L = (cw - geom.pw * s) / 2, T = (ch - geom.ph * s) / 2;
    pc.fillStyle = 'rgba(0,0,0,.35)'; pc.fillRect(L + 4, T + 4, geom.pw * s, geom.ph * s);
    pc.fillStyle = '#fff'; pc.fillRect(L, T, geom.pw * s, geom.ph * s);
    pc.strokeStyle = '#9aa3af'; pc.setLineDash([3, 3]); pc.lineWidth = 1;
    pc.strokeRect(L + geom.clip.x1 * s, T + (geom.ph - geom.clip.y2) * s, (geom.clip.x2 - geom.clip.x1) * s, (geom.clip.y2 - geom.clip.y1) * s);
    pc.setLineDash([]);
    pc.save();
    pc.beginPath(); pc.rect(L + geom.clip.x1 * s, T + (geom.ph - geom.clip.y2) * s, (geom.clip.x2 - geom.clip.x1) * s, (geom.clip.y2 - geom.clip.y1) * s); pc.clip();
    const X = (p) => L + p.x * s, Y = (p) => T + (geom.ph - p.y) * s;
    for (const op of IO.plotOps(currentPlotItems(), geom)) {
      if (op.kind === 'stroke') {
        pc.strokeStyle = op.color; pc.lineWidth = Math.max(0.5, op.width * s);
        pc.beginPath();
        for (const [c, ...pts] of op.d) {
          if (c === 'M') pc.moveTo(X(pts[0]), Y(pts[0]));
          else if (c === 'L') pc.lineTo(X(pts[0]), Y(pts[0]));
          else pc.bezierCurveTo(X(pts[0]), Y(pts[0]), X(pts[1]), Y(pts[1]), X(pts[2]), Y(pts[2]));
        }
        pc.stroke();
      } else if (op.kind === 'fill') {
        pc.fillStyle = op.color; pc.beginPath();
        for (const l of op.loops) l.forEach((p, i) => (i ? pc.lineTo(X(p), Y(p)) : pc.moveTo(X(p), Y(p))));
        pc.fill('evenodd');
      } else if (op.kind === 'image' && op.img && op.img.url) {   // pictures show in the preview as they will print
        const im = imageFor(op.img.url);
        if (im && im.complete && im.naturalWidth) { pc.save(); pc.translate(X({ x: op.x }), Y({ y: op.y })); pc.rotate(-(op.rot || 0)); pc.drawImage(im, 0, -op.h * s, op.w * s, op.h * s); pc.restore(); }
        else if (im && !im._pv) { im._pv = true; im.addEventListener('load', () => updatePlotDialog()); }
      } else if (op.kind === 'text' && op.size * s > 1) {
        pc.save(); pc.translate(X(op.p), Y(op.p)); pc.rotate(-op.rot);
        pc.fillStyle = op.color; pc.font = `${op.size * s}px Arial`; pc.textAlign = op.align || 'left';
        pc.fillText(op.s, 0, 0); pc.restore();
      }
    }
    pc.restore();
  }
  ['#plPaper', '#plArea', '#plFit', '#plScale', '#plCustom', '#plCenter', '#plMono', '#plLw', '#plCtb', '#plPrinter'].forEach((id) => { if ($(id)) $(id).addEventListener('change', updatePlotDialog); });
  $$('input[name=plOrient]').forEach((r) => r.addEventListener('change', updatePlotDialog));
  $('#plWinBtn').onclick = () => {
    $('#dlgPlot').hidden = true;
    runGen('PLOTWINDOW', (function* () {
      const a = yield { type: 'point', prompt: 'Specify first corner of plot area', noSnap: false };
      if (!a || typeof a.x !== 'number') { $('#dlgPlot').hidden = false; return; }
      api.preview = (c) => [{ type: 'pline', closed: true, pts: [a, P(c.x, a.y), c, P(a.x, c.y)] }];
      const b = yield { type: 'point', prompt: 'Specify opposite corner', base: a, noOrtho: true };
      if (b && typeof b.x === 'number') S.plot.window = { x1: Math.min(a.x, b.x), y1: Math.min(a.y, b.y), x2: Math.max(a.x, b.x), y2: Math.max(a.y, b.y) };
      setTimeout(() => { togglePalette('#dlgPlot', true); updatePlotDialog(); }, 0);
    })());
  };
  $('#plPdf').onclick = () => { readPlotDialog(); exportPDF(); autosave(); };
  $('#plPublish').onclick = () => { readPlotDialog(); publish(); };
  $('#plPrint').onclick = () => {
    readPlotDialog();
    const geom = plotGeom(S.plot);
    const svgText = IO.toSVG(currentPlotItems(), geom).replace(/^<\?xml[^>]*>\s*/, '');
    const html = `<!doctype html><html><head><title>Plot — ${esc(fileName)}</title><style>@page{size:${geom.pw}mm ${geom.ph}mm;margin:0}html,body{margin:0}svg{display:block}</style></head><body>${svgText}</body></html>`;
    const frame = document.createElement('iframe');
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
    const cleanup = () => { if (frame.parentNode) frame.parentNode.removeChild(frame); };
    frame.onload = () => {
      try {
        const cw = frame.contentWindow;
        cw.addEventListener('afterprint', () => setTimeout(cleanup, 200), { once: true });
        setTimeout(cleanup, 60000);
        cw.focus();
        cw.print();
      } catch (err) {
        cleanup();
        log('Could not open print dialog: ' + (err.message || err) + '. Use "Save PDF" instead.', 'err');
      }
    };
    frame.srcdoc = html;
    document.body.appendChild(frame);
    autosave();
    log('Sent to the print dialog. Set the printer scale to 100% / "Actual size" for an exact-scale plot.');
  };
  window.addEventListener('resize', () => { const d = $('#dlgPlot'); if (d && !d.hidden) updatePlotDialog(); });
  $('#plCancel').onclick = () => { $('#dlgPlot').hidden = true; cmdInput.focus(); };
  function plot() { openPlotDialog(); }

  /* ---------- in-place text editor ---------- */
  let textEd = null;
  const edEl = $('#mtEditor'), edTa = edEl.querySelector('textarea'), edFmt = $('#mtFmt'), edLook = $('#mtLook'), edRich = $('#mtRich');
  const richEd = RichEdit(edRich, () => syncLook());
  const edNow = () => (textEd && textEd.rich ? edRich : edTa);
  function syncLook() { if (textEd && textEd.rich) edLook.querySelectorAll('.mt-look').forEach((b) => { const on = richEd.state(b.dataset.look); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); }
  const replaceCtrlCodes = (s) => String(s == null ? '' : s)
    .replace(/%%[cC]/g, 'Ø')
    .replace(/%%[dD]/g, '°')
    .replace(/%%[pP]/g, '±');
  const qdWrap = $('#dimQuickWrap'), qdTag = $('#dimQuickTag'), qdEd = $('#dimQuickEd'), qdOk = $('#dimQuickOk');
  let quickDimState = null;
  function closeQuickDimEditor(commit) {
    if (!quickDimState) return false;
    const st = quickDimState;
    quickDimState = null;
    if (qdWrap) qdWrap.hidden = true;
    const raw = qdEd ? qdEd.value : '';
    if (commit && window.CadoraUX && CadoraUX.parseInstantDimInput && CadoraUX.resizedEntityForInstantDim && raw.trim() !== st.initStr) {
      const nv = CadoraUX.parseInstantDimInput(st.hit, raw);
      const cur = byId(st.hit.id);
      if (nv != null && cur && isEditable(cur)) {
        recordChange(() => {
          const upd = CadoraUX.resizedEntityForInstantDim(cur, st.hit, nv);
          if (upd) replaceEntity(cur.id, upd);
        });
      }
    }
    cmdInput.focus({ preventScroll: true });
    render();
    return true;
  }
  function openQuickDimEditor(hit) {
    if (!qdWrap || !qdEd || !hit) return;
    closeTextEditor(false, true);
    closeQuickDimEditor(false);
    const initStr = hit.kind === 'ang' ? Number(hit.rawVal).toFixed(1) : Ent.fmt(hit.rawVal);
    if (qdTag) qdTag.textContent = hit.tag || '';
    qdEd.value = initStr;
    qdWrap.hidden = false;
    const ew = qdWrap.offsetWidth || 120, eh = qdWrap.offsetHeight || 28;
    const x = Math.max(4, Math.min(W - ew - 4, hit.sx - ew / 2));
    const y = Math.max(4, Math.min(H - eh - 4, hit.sy - eh / 2));
    qdWrap.style.left = x + 'px';
    qdWrap.style.top = y + 'px';
    quickDimState = { hit, initStr };
    qdEd.focus();
    qdEd.select();
  }
  if (qdOk) qdOk.onclick = () => closeQuickDimEditor(true);
  if (qdEd) {
    qdEd.addEventListener('keydown', (ev) => {
      ev.stopPropagation();
      if (ev.key === 'Enter') { ev.preventDefault(); closeQuickDimEditor(true); }
      else if (ev.key === 'Escape') { ev.preventDefault(); closeQuickDimEditor(false); }
    });
  }

  function syncEditorAlign(align) {
    edTa.style.textAlign = align; edRich.style.textAlign = align;
    if (edFmt) edFmt.querySelectorAll('.mt-align').forEach((b) => b.classList.toggle('on', b.dataset.align === align));
  }
  function openTextEditor(o, done) {
    closeTextEditor(false, true);
    let s = w2s(o.at), sc = MAP.s;
    if (window.View3D && View3D.active() && View3D.toScreen) {
      const w0 = o.plane && Ent.planeTo3D ? Ent.planeTo3D(o.plane, o.at) : o.at;
      const w1 = o.plane && Ent.planeTo3D ? Ent.planeTo3D(o.plane, { x: o.at.x, y: o.at.y + (o.h || 2.5) }) : { x: o.at.x, y: o.at.y + (o.h || 2.5), z: o.at.z || 0 };
      const q = View3D.toScreen([w0.x, w0.y, w0.z || 0]);
      if (q) { const o = View3D.origin(); s = P(q[0] + o[0], q[1] + o[1]); }
      const h0 = o.h || 2.5;
      const q2 = View3D.toScreen([w1.x, w1.y, w1.z || 0]);
      if (q && q2) sc = Math.max(0.01, Math.hypot(q2[0] - q[0], q2[1] - q[1]) / h0);
    }
    const px = Math.max(12, Math.min(40, o.h * sc));
    let align = o.align || 'left';
    const styleMeta = o.styleMeta || null;
    if (edFmt) edFmt.hidden = !o.allowAlign;
    const isRich = o.raw != null, box = isRich ? edRich : edTa;
    edTa.hidden = isRich; edRich.hidden = !isRich; edLook.hidden = !isRich;
    box.style.fontSize = px + 'px'; box.style.lineHeight = isRich ? '1.4' : (px * 1.4) + 'px'; box.style.height = '';
    if (isRich) { box.style.fontFamily = Ent.fontCss(o.font); box.style.width = (o.w ? Math.max(200, o.w * sc) : 280) + 'px'; }
    edTa.style.fontWeight = (styleMeta && styleMeta.bold) ? 'bold' : 'normal';
    edTa.style.fontStyle = (styleMeta && styleMeta.italic) ? 'italic' : 'normal';
    edTa.style.width = (o.w ? Math.max(140, o.w * sc) : 280) + 'px';
    if (isRich) richEd.open(o.raw, o.look, o.h, o.oneLine); else edTa.value = o.value || '';
    syncEditorAlign(align);
    edEl.hidden = false;
    const position = () => {
      const ew = edEl.offsetWidth, eh = edEl.offsetHeight;
      let x = o.w ? s.x : (align === 'right' ? s.x - ew : align === 'center' ? s.x - ew / 2 : s.x);
      let y = s.y;
      x = Math.max(4, Math.min(W - ew - 4, x)); y = Math.max(4, Math.min(H - eh - 4, y));
      edEl.style.left = x + 'px'; edEl.style.top = y + 'px';
    };
    position();
    textEd = {
      done,
      styleMeta,
      rich: isRich,
      ownAlign: true,
      get align() { return align; },
      setAlign(a) { align = a || 'left'; this.ownAlign = false; syncEditorAlign(align); position(); },
    };
    const toEnd = () => { if (isRich) { richEd.focus(); const n = [...richEd.sel().chars].length; richEd.select(n); syncLook(); } else { edTa.focus(); edTa.setSelectionRange(edTa.value.length, edTa.value.length); } };
    toEnd();
    const mine = textEd; setTimeout(() => { if (textEd === mine && document.activeElement !== edNow()) toEnd(); }, 0);
  }
  function closeTextEditor(commit, silent) {
    if (!textEd) return false;
    const d = textEd.done, isRich = textEd.rich, meta = { align: textEd.align, styleMeta: textEd.styleMeta };
    if (isRich) meta.model = richEd.model(textEd.ownAlign);
    const v = isRich ? TextFmt.plainOf(meta.model.chars) : edTa.value;
    textEd = null;
    edEl.hidden = true;
    cmdInput.focus({ preventScroll: true });
    if (!silent) d(commit ? v : null, meta);
    return true;
  }
  if (edFmt) {
    edFmt.querySelectorAll('.mt-align').forEach((b) => {
      b.onclick = () => { if (textEd) textEd.setAlign(b.dataset.align); edNow().focus({ preventScroll: true }); };
    });
  }
  edEl.querySelectorAll('.mt-fmt button').forEach((b) => b.addEventListener('mousedown', (ev) => ev.preventDefault()));      // the marked words stay marked
  edLook.querySelectorAll('.mt-look').forEach((b) => { b.onclick = () => { richEd.focus(); richEd.toggle(b.dataset.look); syncLook(); }; });
  $('#mtStack').onclick = () => { richEd.focus(); if (!richEd.stack()) log('Stack: mark a text such as 1/2, +0.2^-0.1 or 3#4 first.', 'muted'); };
  $('#mtSymbol').onclick = () => { if (window.SymbolPanel) SymbolPanel.toggle(true); };
  document.addEventListener('selectionchange', () => { if (textEd && textEd.rich && document.activeElement === edRich) syncLook(); });
  edRich.addEventListener('keydown', (ev) => {
    ev.stopPropagation();
    if (ev.isComposing) return;
    if (ev.key === 'Escape') { ev.preventDefault(); closeTextEditor(false); }
    else if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); closeTextEditor(true); }
    else if (ev.key === 'Tab' && !ev.ctrlKey && !ev.altKey && !ev.metaKey) { ev.preventDefault(); richEd.insert('\t'); }
  });
  edTa.addEventListener('input', () => {
    const v = edTa.value;
    if (!/%%[cdp]/i.test(v)) return;
    const pos = edTa.selectionStart == null ? v.length : edTa.selectionStart;
    const before = replaceCtrlCodes(v.slice(0, pos));
    const after = replaceCtrlCodes(v.slice(pos));
    edTa.value = before + after;
    edTa.setSelectionRange(before.length, before.length);
  });
  edTa.addEventListener('keydown', (ev) => {
    ev.stopPropagation();
    if (ev.key === 'Escape') { ev.preventDefault(); closeTextEditor(false); }
    else if (ev.key === 'Tab' && !ev.ctrlKey && !ev.altKey && !ev.metaKey) {   // a tab character, as in AutoCAD's text editor
      ev.preventDefault();
      const a = edTa.selectionStart, b = edTa.selectionEnd;
      edTa.value = edTa.value.slice(0, a) + '\t' + edTa.value.slice(b);
      edTa.selectionStart = edTa.selectionEnd = a + 1;
      edTa.dispatchEvent(new Event('input'));
    }
    else if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); closeTextEditor(true); }
  });
  $('#mtOk').onclick = () => closeTextEditor(true);
  $('#mtCancel').onclick = () => closeTextEditor(false);
  const EDITABLE_TEXT_TYPES = new Set(['mtext', 'text', 'leader', 'dim']);
  function extractMTextMeta(e, raw) {
    let font = e.font || null, bold = !!e.bold, italic = !!e.italic, paraAlign = null;
    if (typeof MText !== 'undefined' && raw) {
      const runs = MText.parse(raw).flat();
      const first = runs.find((r) => (r.text && r.text.trim()) || r.font || r.bold || r.italic || r.paraAlign) || runs[0];
      if (first) {
        if (!font && first.font) font = first.font;
        if (first.bold) bold = true;
        if (first.italic) italic = true;
        if (first.paraAlign) paraAlign = first.paraAlign;
      }
    }
    return { font, bold, italic, paraAlign };
  }
  function editorSpecFor(e) {
    let at, rawValue, h = e.h || S.textHeight, w = 0, align = 'left', allowAlign = false, styleMeta = null;
    if (e.type === 'mtext') {
      at = P(e.x, e.y); rawValue = e.text; w = e.w; allowAlign = true;
      align = (e.align && e.align !== 'left') ? e.align : (extractMTextMeta(e, e.text).paraAlign || e.align || 'left');
    } else if (e.type === 'text') {
      at = P(e.x, e.y + e.h * 1.3); rawValue = e.text; allowAlign = true;
      align = e.align || 'left';
    } else if (e.type === 'leader') {
      const l = e.pts[e.pts.length - 1]; at = P(l.x + h * 1.4, l.y + h * 0.5); rawValue = e.text || '';
    } else if (e.type === 'dim') {
      const tp = Ent.prims(e).find((pr) => pr.k === 'text');
      if (tp) { h = tp.h || h; at = P(tp.p.x, tp.p.y + h * 1.3); align = tp.align || 'center'; }
      else { at = P(e.ox, e.oy + h * 1.5); align = 'center'; }
      const d = dimDefaultText(e), ds = Ent.dimStyleOf(e);
      return { at, w, h, align, allowAlign, styleMeta, raw: String(e.text || '<>').replace('<>', () => d.replace(/([\\{}])/g, '\\$1')), font: ds.font, look: { bold: !!ds.bold, italic: !!ds.italic }, oneLine: false, plane: e.plane || null };
    } else if (e.type === 'gdtol' && Array.isArray(e.rows)) {
      const b = Ent.bbox(e);
      at = P(b.x1, b.y2 + h * 0.3); h = (e.h || h) * 0.5;
      return { at, w, h, align: 'left', allowAlign: false, styleMeta: null, value: tolRowsText(e), plane: e.plane || null };
    } else if (e.type === 'gdtol') {
      const b = Ent.bbox(e);
      at = P((b.x1 + b.x2) / 2, b.y2 + h * 0.4); align = 'center';
      const matSym = { M: ' \u24c2', L: ' \u24c1', R: ' \u24c7' }[e.mat] || '';
      rawValue = `${e.dia ? '\u00d8' : ''}${e.tol == null ? '' : e.tol}${matSym}` + (e.datums || []).filter(Boolean).map((d) => '\n' + d).join('');
    } else if (e.type === 'datum') {
      at = P(e.x, e.y + h * 1.6); align = 'center';
      rawValue = e.letter || 'A';
    } else return null;
    if (e.type === 'text' || e.type === 'mtext' || e.type === 'leader') return { at, w, h, align, allowAlign, raw: e.type !== 'leader' && e.field ? Ent.fieldText(e) : rawValue || '', font: e.font || (Ent.tstyle(e.style) || {}).font, look: TextFmt.baseOf(e), oneLine: e.type === 'text', plane: e.plane || null };
    const value = (typeof MText !== 'undefined') ? replaceCtrlCodes(MText.plain(rawValue || '')) : replaceCtrlCodes(rawValue || '');
    return { at, w, h, align, allowAlign, styleMeta, value, plane: e.plane || null };
  }
  function applyTextEdit(t, v, meta) {
    const clean = replaceCtrlCodes(v);
    if (t.type === 'text' || t.type === 'mtext') {
      if (meta && meta.align) t.align = meta.align;
      if (meta && meta.styleMeta) {
        if (meta.styleMeta.font) t.font = meta.styleMeta.font;
        if (meta.styleMeta.bold) t.bold = true;
        if (meta.styleMeta.italic) t.italic = true;
      }
    }
    if (meta && meta.model && ['text', 'mtext', 'leader', 'dim'].includes(t.type)) {      // written in the rich editor: words with a look of their own
      const m = trimEnd(meta.model);
      if (t.type === 'dim') {
        const stored = dimTextStored(t, clean), d = dimDefaultText(t), esc = d.replace(/([\\{}])/g, '\\$1');
        const own = m.chars.some((c) => TextFmt.FLAGS.some((k) => !!c[k] !== !!Ent.dimStyleOf(t)[k]) || c.stack || ['font', 'height', 'relHeight', 'color', 'colorIndex', 'width'].some((k) => c[k] != null));
        const ds = Ent.dimStyleOf(t); t.text = own ? TextFmt.fromModel(m, { bold: ds.bold, italic: ds.italic }).text.replace(esc, '<>') : stored;
        if (t.text === '<>') t.text = '';
      } else { if (t.field) { if (clean === Ent.fieldText(t)) return; delete t.field; } TextFmt.put(t, m); }
      return;
    }
    if (t.type === 'text') t.text = clean.replace(/\s*\n\s*/g, ' ');
    else if (t.type === 'dim') t.text = dimTextStored(t, clean);
    else if (t.type === 'gdtol' && Array.isArray(t.rows)) t.rows = tolRowsFrom(t.rows, clean);
    else if (t.type === 'gdtol') {
      const lines = clean.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
      let first = lines[0] || '';
      t.dia = first.includes('\u00d8') || /%%c/i.test(first);
      first = first.replace(/\u00d8/g, '').replace(/%%c/gi, '').trim();
      t.mat = '';
      if (first.includes('\u24c2') || /\(M|MMC\)/i.test(first)) t.mat = 'M';
      else if (first.includes('\u24c1') || /\(L|LMC\)/i.test(first)) t.mat = 'L';
      else if (first.includes('\u24c7') || /\(R|RFS\)/i.test(first)) t.mat = 'R';
      first = first.replace(/[\u24c2\u24c1\u24c7]/g, '').replace(/\((M|L|R|MMC|LMC|RFS)\)/gi, '').trim();
      t.tol = first || t.tol || '0.05';
      t.datums = lines.slice(1).join(' ').split(/\s+/).filter(Boolean).slice(0, 3).map((x) => x.toUpperCase());
    }
    else if (t.type === 'datum') t.letter = (clean.trim().split(/\s+/)[0] || 'A').toUpperCase().slice(0, 3);
    else {
      // the editor shows plain text: keep the paragraph indent / tab-stop code (\pxi-7.5,l7.5,t7.5;) of numbered notes
      const pcode = t.type === 'mtext' && /\\p[^;\\]*[ilt][^;\\]*;/.exec(t.text || '');
      t.text = (pcode ? pcode[0] : '') + clean.replace(/\s+$/, '');
    }
  }
  /* blanks and empty lines at the end are left out */
  const trimEnd = (m) => { const chars = m.chars.slice(); let paras = m.paras; while (chars.length && !chars[chars.length - 1].stack && /\s/.test(chars[chars.length - 1].ch)) if (chars.pop().ch === '\n') paras = paras.slice(0, -1); return { chars, paras }; };
  const editTextOf = (e) => {
    if (e && e.type === 'leader' && !String(e.text || '').trim() && e._annot) {
      const an = ents().find((x) => x._dxfHandle && String(x._dxfHandle).toUpperCase() === String(e._annot).toUpperCase());
      if (an && an !== e) return editTextOf(an);
    }
    if (e && e.type === 'leader' && !String(e.text || '').trim() && e._src && e.pts && e.pts.length) {
      // no link (or the note is elsewhere): the note or frame right at the end of the leader
      const end = e.pts[e.pts.length - 1], tol = Math.max(e.h || 0, e.asz || 0, 1) * 2;
      let best = null, bd = tol;
      for (const x of ents()) {
        if (x === e || !['mtext', 'text', 'gdtol'].includes(x.type)) continue;
        const b = Ent.bbox(x); if (!b) continue;
        const d = Math.hypot(Math.max(b.x1 - end.x, 0, end.x - b.x2), Math.max(b.y1 - end.y, 0, end.y - b.y2));
        if (d <= bd) { bd = d; best = x; }
      }
      if (best) return editTextOf(best);
    }
    if (!e || !isEditable(e)) return false;
    const spec = editorSpecFor(e);
    if (!spec) return false;
    openTextEditor(spec, (v, meta) => {
      if (v == null) return;
      recordChange(() => {
        const t = Ent.clone(e);
        if (e.type === 'dim' && (S.dimDrive || S.autoDim)) {
          const clean = replaceCtrlCodes(v);
          const U = window.WebCADUpdates;
          const nv = U && U.parseDimNumericValue && clean.trim() !== dimDefaultText(e)
            ? U.parseDimNumericValue(e, clean)
            : null;
          if (nv != null && U.driveDimChange) {
            t.text = '';
            if (U.driveDimChange(ents(), t, nv)) { replaceEntity(e.id, t); return; }
          }
        }
        applyTextEdit(t, v, meta);
        if ((e.type === 'text' || e.type === 'mtext') && !t.text.trim()) { removeEntity(e.id); return; }
        replaceEntity(e.id, t);
      });
    });
    return true;
  };
  function isBlockReferencedElsewhere(blockName, ownerId) {
    const hasRef = (list, skipId) => list.some((x) => x.id !== skipId && (
      (x.type === 'insert' && x.name === blockName) ||
      (x.type === 'insert' && doc.blocks[x.name] && Ent.usesBlock(x, blockName))
    ));
    if (hasRef(doc.entities, ownerId)) return true;
    if ((doc.layouts || []).some((L) => hasRef(L.ents || [], ownerId))) return true;
    for (const [n, b] of Object.entries(doc.blocks)) {
      if (n !== blockName && (b.ents || []).some((x) => Ent.usesBlock(x, blockName))) return true;
    }
    return false;
  }
  function findAnonBlockText(ins, worldPt, tol, seen = new Set()) {
    const def = doc.blocks[ins.name];
    if (!def || !def.ents || seen.has(ins.name)) return null;
    seen.add(ins.name);
    const m = Ent.insertMatrix(ins, def.base || P(0, 0));
    let bestHit = null, bestDist = tol;
    const textCands = [];
    for (let i = 0; i < def.ents.length; i++) {
      const child = def.ents[i];
      const worldChild = Ent.transform(child, m);
      if (EDITABLE_TEXT_TYPES.has(child.type)) {
        const cand = { path: [{ blockName: ins.name, idx: i }], worldChild };
        textCands.push(cand);
        const d = Ent.hitDist(worldChild, worldPt, tol);
        if (d <= bestDist) { bestDist = d; bestHit = cand; }
      } else if (child.type === 'insert' && child.name.startsWith('*') && doc.blocks[child.name]) {
        const nested = findAnonBlockText(worldChild, worldPt, tol, seen);
        if (nested) {
          const cand = { path: [{ blockName: ins.name, idx: i }, ...nested.path], worldChild: nested.worldChild };
          textCands.push(cand);
          const d = Ent.hitDist(nested.worldChild, worldPt, tol);
          if (d <= bestDist) { bestDist = d; bestHit = cand; }
        }
      }
    }
    seen.delete(ins.name);
    if (bestHit) return bestHit;
    if ((ins.name.startsWith('*D') && textCands.length) || textCands.length === 1) return textCands[0];
    return null;
  }
  const cellRaw = (s) => (Ent.isRichCell(s) ? s : String(s).replace(/([\\{}])/g, '\\$1'));      // a cell without codes is meant as it stands
  function editEntityAt(id, wpt) {
    const e = byId(id);
    if (!e || !isEditable(e)) return false;
    if (cmd && cmd.name === 'GRIP') cancelCommand();
    if (e.type === 'insert' && doc.blocks[e.name] && e.name.startsWith('*')) return editAnonBlockText(e, wpt);
    return editTextOf(e);
  }
  function editAnonBlockText(e, worldPt) {
    if (!e || e.type !== 'insert' || !isEditable(e) || !e.name.startsWith('*') || !doc.blocks[e.name]) return false;
    const tol = (window.View3D && View3D.active()) ? 1e9 : CadoraCursor.reach(S) / MAP.s;
    const target = findAnonBlockText(e, worldPt, tol);
    if (!target) return false;
    const spec = editorSpecFor(target.worldChild);
    if (!spec) return false;
    openTextEditor(spec, (v, meta) => {
      if (v == null) return;
      recordChange(() => {
        const newBlocks = {};
        let renamedFrom = null, renamedTo = null;
        for (let j = target.path.length - 1; j >= 0; j--) {
          const { blockName, idx } = target.path[j];
          const src = newBlocks[blockName] || doc.blocks[blockName];
          if (!src || !src.ents || !src.ents[idx]) return;
          const nb = { ...src, ents: src.ents.map(Ent.clone) };
          if (j === target.path.length - 1) applyTextEdit(nb.ents[idx], v, meta);
          else if (renamedFrom) nb.ents[idx].name = renamedTo;
          const shared = j === 0
            ? isBlockReferencedElsewhere(blockName, e.id)
            : Object.entries(doc.blocks).some(([n, b]) => n !== target.path[j - 1].blockName && (b.ents || []).some((x) => Ent.usesBlock(x, blockName)));
          if (shared) {
            let k = 1;
            while (doc.blocks[blockName + '_' + k] || newBlocks[blockName + '_' + k]) k++;
            const fresh = blockName + '_' + k;
            newBlocks[fresh] = nb;
            renamedFrom = blockName;
            renamedTo = fresh;
          } else {
            newBlocks[blockName] = nb;
            renamedFrom = null;
            renamedTo = null;
          }
        }
        doc.blocks = { ...doc.blocks, ...newBlocks };
        const t = Ent.clone(e);
        if (renamedTo) t.name = renamedTo;
        replaceEntity(e.id, t);
      });
    });
    return true;
  }
  canvas.addEventListener('dblclick', (ev) => {
    if (ev.button !== 0) return;
    const [sx, sy] = localXY(ev);
    const prm = space.mode === 'model' && window.Cons && Cons.paramAt(sx, sy);
    if (prm) { startCommand('-PARAMETERS:' + prm); return; }
    if (space.mode !== 'model') {
      syncMap();
      const pp = paperPoint(sx, sy);
      const vp = vportAt(pp);
      const hits = pickAllAt(s2w(sx, sy), true);
      const directHit = hits.find((h) => !h.fillOnly && h.e.type !== 'vport');
      if (space.mode === 'paper' && vp && (!directHit || (directHit.e.type === 'insert' && (directHit.e.view || (doc.blocks[directHit.e.name] && doc.blocks[directHit.e.name].xref))))) { setSpace({ mode: 'mspace', li: space.li, vid: vp.id }); return; }
      if (space.mode === 'mspace' && (!vp || vp.id !== space.vid)) { setSpace(vp ? { mode: 'mspace', li: space.li, vid: vp.id } : { mode: 'paper', li: space.li }); return; }
    }
    syncMap();
    const wpt = s2w(sx, sy);
    const id = pickAt(wpt, true);
    if (!id) return;
    if (cmd && cmd.name === 'GRIP') cancelCommand();
    const e = byId(id);
    if (e.type === 'insert' && e.arr) { selection.clear(); selection.add(id); refreshSelectionUI(); startCommand('ARRAYEDIT'); return; }
    if (e.type === 'insert' && !e.view && doc.blocks[e.name] && doc.blocks[e.name].ents.some((k) => k.type === 'attdef')) { editAttributes(id); return; }
    if (e.type === 'insert' && !e.view && doc.blocks[e.name] && !doc.blocks[e.name].xref && !e.name.startsWith('*')) { editBlock(e.name); return; }
    if (e.type === 'insert' && doc.blocks[e.name] && e.name.startsWith('*') && editAnonBlockText(e, wpt)) return;
    if (e.type === 'insert' && doc.blocks[e.name] && isUserAnon(e.name)) { editBlock(e.name); return; }
    if (e.type === 'hatch') { openHatchEditor(id); return; }
    if (e.type === 'spline') { selection.clear(); selection.add(id); refreshSelectionUI(); startCommand('SPLINEDIT'); return; }
    if (e.type === 'table') {
      const cell = Ent.tableCellAt(e, wpt);
      if (cell) {
        let cx = e.x; for (let c = 0; c < cell.c; c++) cx += e.cols[c];
        let cy = e.y; for (let r = 0; r < cell.r; r++) cy -= e.rows[r];
        const W0 = e.titleRow && cell.r === 0 ? e.cols.reduce((x, y) => x + y, 0) : e.cols[cell.c];
        openTextEditor({ at: e.rot ? G.ap(G.mRotate(P(e.x, e.y), e.rot), P(cx, cy)) : P(cx, cy), w: W0, h: e.th, align: 'center', raw: cellRaw((e.cells[cell.r] && e.cells[cell.r][cell.c]) || ''), oneLine: true, font: (Ent.tstyle(e.style) || {}).font, look: { bold: !!(Ent.tstyle(e.style) || {}).bold, italic: !!(Ent.tstyle(e.style) || {}).italic } }, (v, meta) => {
          if (v == null) return;
          const st = Ent.tstyle(e.style) || {}, m = meta.model; if (m.chars.some((c) => TextFmt.FLAGS.some((k) => !!c[k] !== !!st[k]) || c.stack)) v = TextFmt.fromModel(trimEnd(m), { bold: st.bold, italic: st.italic }).text;
          recordChange(() => { const t = Ent.clone(e); while (t.cells.length <= cell.r) t.cells.push([]); t.cells[cell.r][cell.c] = v.replace(/\s*\n\s*/g, ' ').trim(); replaceEntity(e.id, t); });
        });
        return;
      }
    }
    if (!editTextOf(e)) { selection.clear(); selection.add(id); refreshSelectionUI(); togglePalette('#palProps', true); render(); }
  });

  /* ---------- Hatch creation & editor panel ---------- */
  let editHatchId = null, hatchEditSnap = null;
  function drawHatchSwatch(h) {
    const cv = $('#htPreview'), pc = cv.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    cv.width = 64 * dpr; cv.height = 64 * dpr; pc.setTransform(dpr, 0, 0, dpr, 0, 0);
    pc.fillStyle = '#1d232b'; pc.fillRect(0, 0, 64, 64);
    if (h.grad) {
      const a = h.grad.angle || 0, r = 34;
      const gr = h.grad.type === 'radial'
        ? pc.createRadialGradient(32, 32, 0, 32, 32, r)
        : pc.createLinearGradient(32 - Math.cos(a) * r, 32 + Math.sin(a) * r, 32 + Math.cos(a) * r, 32 - Math.sin(a) * r);
      gr.addColorStop(0, h.grad.c1 || '#1e64c8'); gr.addColorStop(1, h.grad.c2 || '#ffffff');
      pc.fillStyle = gr; pc.fillRect(4, 4, 56, 56);
      return;
    }
    const sample = { type: 'hatch', pattern: h.pattern || 'ANSI31', scale: 1.6, angle: h.angle || 0, loops: [[P(0, 0), P(40, 0), P(40, 40), P(0, 40)]] };
    pc.strokeStyle = pc.fillStyle = '#d7dce4'; pc.lineWidth = 1;
    const T = (p) => [4 + p.x * 1.4, 60 - p.y * 1.4];
    pc.beginPath();
    for (const pr of Ent.prims(sample)) {
      if (pr.k === 'seg') { pc.moveTo(...T(pr.a)); pc.lineTo(...T(pr.b)); }
      else if (pr.k === 'fill') { pc.fillRect(4, 4, 56, 56); }
    }
    pc.stroke();
  }
  function syncHatchPanel(override) {
    const h = override || (editHatchId != null ? byId(editHatchId) : null);
    const isEdit = !!(h && editHatchId != null);
    const isGrad = !!(h && h.grad) || (!isEdit && S.hatchPattern === 'GRADIENT');
    const patVal = isGrad ? 'GRADIENT' : (h ? (h.pattern || 'ANSI31') : (S.hatchPattern || 'ANSI31'));
    const pats = Object.keys(HATCH_PATTERNS);
    $('#htTitle').textContent = isEdit ? 'HATCH EDITOR' : 'HATCH CREATION';
    $('#htSelect').hidden = isEdit;
    $('#htCancel').hidden = !isEdit;
    $('#htClose').textContent = isEdit ? 'Apply & Close' : 'Close Hatch Creation';
    $('#htTip').textContent = isEdit ? 'Changes preview live on canvas. Enter/Apply to save, Esc to cancel.' : 'Hover inside closed areas for live preview. Press Enter when done.';
    $('#htPattern').innerHTML = pats.map((p) => `<option value="${p}" ${p === patVal ? 'selected' : ''}>${p}</option>`).join('') +
      `<option value="GRADIENT" ${patVal === 'GRADIENT' ? 'selected' : ''}>GRADIENT</option>`;
    if (document.activeElement !== $('#htScale')) $('#htScale').value = isEdit ? +(+(h.scale || 1)).toFixed(6) : S.hatchScale;
    const angDeg = isEdit ? G.deg(G.normAng(h.grad ? (h.grad.angle || 0) : (h.angle || 0))) : S.hatchAngle;
    if (document.activeElement !== $('#htAngle')) $('#htAngle').value = +(+angDeg).toFixed(6);
    $('#htScaleRow').hidden = patVal === 'SOLID' || patVal === 'GRADIENT';
    $('#htGradTypeRow').hidden = !isGrad;
    $('#htGradColRow').hidden = !isGrad;
    if (isGrad) {
      const g = (h && h.grad) || { type: S.gradType || 'linear', c1: S.gradC1 || '#1e64c8', c2: S.gradC2 || '#ffffff', angle: G.rad(S.gradAngle || 0) };
      $('#htGradType').value = g.type || 'linear';
      $('#htGradC1').value = g.c1 || '#1e64c8';
      $('#htGradC2').value = g.c2 || '#ffffff';
    }
    $('#htAnno').value = isEdit ? (h.anno ? '1' : '0') : (S.annoNew ? '1' : '0');
    drawHatchSwatch(isEdit ? h : { pattern: patVal, scale: S.hatchScale, angle: G.rad(S.hatchAngle), grad: isGrad ? { type: S.gradType || 'linear', c1: S.gradC1 || '#1e64c8', c2: S.gradC2 || '#ffffff', angle: G.rad(S.hatchAngle || 0) } : null });
  }
  function openHatchEditor(id) {
    const h = byId(id);
    if (!h || h.type !== 'hatch') return;
    if (cmd) cancelCommand();
    editHatchId = id;
    hatchEditSnap = serialize();
    selection.clear(); selection.add(id); refreshSelectionUI();
    const p = $('#palHatch');
    p.hidden = false; p.style.zIndex = nextZ();
    syncHatchPanel(h);
    render();
  }
  function finishHatchEditor(save) {
    if (editHatchId == null) { $('#palHatch').hidden = true; return; }
    const snap = hatchEditSnap;
    editHatchId = null; hatchEditSnap = null;
    $('#palHatch').hidden = true;
    if (!save && snap) restore(snap);
    else if (save && snap && serialize() !== snap) { pushUndo(snap); autosave(); }
    refreshAll(); cmdInput.focus();
  }
  function applyHatchFields() {
    const pat = $('#htPattern').value;
    const sc = parseFloat($('#htScale').value);
    const ang = parseFloat($('#htAngle').value);
    const gt = $('#htGradType').value;
    const c1 = $('#htGradC1').value;
    const c2 = $('#htGradC2').value;
    const anno = $('#htAnno').value === '1';
    if (editHatchId != null) {
      const h = byId(editHatchId);
      if (!h || !isEditable(h)) return;
      const t = Ent.clone(h);
      if (pat === 'GRADIENT') {
        t.pattern = 'SOLID'; delete t.pat;
        t.grad = { type: gt || 'linear', c1: c1 || '#1e64c8', c2: c2 || '#ffffff', angle: isFinite(ang) ? G.rad(ang) : (h.grad ? h.grad.angle || 0 : 0) };
      } else {
        delete t.grad;
        if (pat !== t.pattern) delete t.pat;
        t.pattern = pat;
        if (isFinite(sc) && sc > 0) t.scale = sc;
        if (isFinite(ang)) t.angle = G.rad(ang);
      }
      t.anno = anno;
      replaceEntity(editHatchId, t);
      syncHatchPanel(t);
      if (!$('#palProps').hidden && !$('#palProps').contains(document.activeElement)) updateProps();
      render();
      return;
    }
    S.hatchPattern = pat;
    if (isFinite(sc) && sc > 0) S.hatchScale = sc;
    if (isFinite(ang)) S.hatchAngle = ang;
    if (pat === 'GRADIENT') { S.gradType = gt; S.gradC1 = c1; S.gradC2 = c2; }
    S.annoNew = anno;
    syncHatchPanel(); autosave(); render();
  }
  ['#htPattern', '#htGradType', '#htAnno'].forEach((s) => { $(s).onchange = applyHatchFields; });
  ['#htScale', '#htAngle', '#htGradC1', '#htGradC2'].forEach((s) => { $(s).oninput = applyHatchFields; $(s).onchange = applyHatchFields; });
  $('#palHatch').addEventListener('keydown', (ev) => {
    if (editHatchId == null) return;
    if (ev.key === 'Enter') { ev.preventDefault(); finishHatchEditor(true); }
    else if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); finishHatchEditor(false); }
  });
  $('#htClose').onclick = () => { if (editHatchId != null) finishHatchEditor(true); else if (cmd && cmd.name === 'HATCH') submit(''); };
  $('#htCancel').onclick = () => finishHatchEditor(false);
  $('#palHatch .pal-close').onclick = () => { if (editHatchId != null) finishHatchEditor(true); else if (cmd && cmd.name === 'HATCH') submit(''); else $('#palHatch').hidden = true; };
  $('#htSelect').onclick = () => { if (cmd && cmd.name === 'HATCH' && cmd.req && cmd.req.options) { log('Select', 'muted'); step({ option: 'Select' }); } };

  /* the drawing's paper-space objects (title block, notes, viewports) as Layout1, on the smallest sheet that holds them */
  function paperLayout(paper, nd, name, inch) {
    const L = { ...newLayout(name || 'Layout1'), init: true, ents: paper.map((e) => ({ ...e, id: nd.nextId++ })) };
    let b = null;
    for (const e of L.ents) {
      const r = e.type === 'vport' ? { x1: e.x1, y1: e.y1, x2: e.x2, y2: e.y2 } : Ent.bbox(e, nd.blocks);
      if (!r || !isFinite(r.x1)) continue;
      b = b ? { x1: Math.min(b.x1, r.x1), y1: Math.min(b.y1, r.y1), x2: Math.max(b.x2, r.x2), y2: Math.max(b.y2, r.y2) } : { ...r };
    }
    if (b) {
      const atOrigin = b.x1 >= -1 && b.y1 >= -1 && b.x1 <= 50 && b.y1 <= 50;   // the sheet starts at 0,0: margins count
      let w = atOrigin ? b.x2 : b.x2 - b.x1, h = atOrigin ? b.y2 : b.y2 - b.y1; const fits = ([pw, ph]) => Math.max(pw, ph) >= Math.max(w, h) - 1 && Math.min(pw, ph) >= Math.min(w, h) - 1;
      if (inch && Math.max(w, h) <= 50) { L.unit = 'in'; w *= 25.4; h *= 25.4; }      // a sheet said to be in inches but larger than any paper was drawn in millimetres
      const sizes = Object.entries(IO.PAPERS).sort((a, c) => a[1][0] * a[1][1] - c[1][0] * c[1][1]);
      L.paper = (sizes.find(([, s]) => fits(s)) || sizes[sizes.length - 1])[0];
      L.orient = h > w ? 'portrait' : 'landscape';
      // sheets drawn away from the origin are moved onto the paper
      if (!atOrigin) {
        L.ents = L.ents.map((e) => (e.type === 'vport' ? { ...e, x1: e.x1 - b.x1, x2: e.x2 - b.x1, y1: e.y1 - b.y1, y2: e.y2 - b.y1 } : Ent.transform(e, G.mTranslate(-b.x1, -b.y1))));
        L.dxfShift = { x: -b.x1, y: -b.y1 };   // objects kept verbatim from the file are drawn with the same shift
      }
    }
    return L;
  }
  /* Drawings saved by versions before 1.2.46 keep AutoCAD LEADER / MULTILEADER objects as display-only
     records: open them as leaders that can be selected and edited (unchanged ones are still saved verbatim). */
  function adoptRawLeaders(nd) {
    const raw = nd.dxfRaw;
    if (!raw || !window.DxfProxy || !DxfProxy.toLeader) return;
    const dec = (s) => String(s).replace(/%%[cC]/g, 'Ø').replace(/%%[dD]/g, '°').replace(/%%[pP]/g, '±').replace(/%%%/g, '%')
      .replace(/\\U\+([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
    const take = (list, put) => (!Array.isArray(list) ? list : list.filter((r) => {
      if (!r || !['LEADER', 'MULTILEADER', 'MLEADER', 'TOLERANCE'].includes(r.type)) return true;
      const g = r.groups || [];
      const isTol = r.type === 'TOLERANCE';
      if (isTol && !DxfProxy.toTolerance) return true;
      let L = null;
      try { L = isTol ? DxfProxy.toTolerance(g, nd) : DxfProxy.toLeader(r.type, g, nd); } catch (err) { L = null; }
      if (!L) return true;
      const f = (c) => { const p = g.find((q) => +q[0] === c); return p ? p[1] : undefined; };
      const e = { type: isTol ? 'gdtol' : 'leader', layer: String(f(8) != null ? f(8) : '0'), ...L };
      const c = f(62); if (c != null && +c > 0 && +c < 256) e.color = +c;
      const tc = f(420); if (tc != null && String(tc).trim() && Number.isInteger(+tc) && +tc >= 0 && +tc <= 0xffffff) e.trueColor = +tc;
      if (L.text) e.text = dec(L.text);
      const h = f(5); if (h) e._dxfHandle = String(h);
      if (r.type === 'LEADER' && f(340)) e._annot = String(f(340));
      e._src = { type: r.type, groups: g, owner: r.owner };
      e._srcSig = isTol ? DxfProxy.tolSig(e) : DxfProxy.leaderSig(e);
      put(e);
      return false;
    }));
    raw.entities = take(raw.entities, (e) => { e.id = nd.nextId++; nd.entities.push(e); });
    const lays = nd.layouts || [];
    if (lays.length) {
      raw.paper = take(raw.paper, (e) => {
        const own = String(e._src.owner || '').toUpperCase();
        const L = lays.find((x) => x.dxfRec && String(x.dxfRec).toUpperCase() === own) || lays[0];
        e.id = nd.nextId++; (L.ents = L.ents || []).push(e);
      });
    }
    for (const def of Object.values(nd.blocks || {})) if (def && def.raw) def.raw = take(def.raw, (e) => { (def.ents = def.ents || []).push(e); });
  }
  /* A picture pasted into the drawing (OLE2FRAME) opens as a picture object that can be selected, moved, scaled and
     copied. The original record is kept (doc.dxfRaw.ole) and goes back into the file with the new corners. */
  function adoptRawOle(nd) {
    const hasBlockOle = Object.values(nd.blocks || {}).some((d) => d && Array.isArray(d.raw) && d.raw.some((r) => r && r.type === 'OLE2FRAME'));
    if (!nd.dxfRaw && hasBlockOle) nd.dxfRaw = { entities: [], paper: [] };
    const raw = nd.dxfRaw;
    if (!raw || !window.Ole || !Ole.frameCorners) return;
    /* takes the OLE2FRAME records out of a record list and hands each one over as a picture object */
    const take = (list, put) => (!Array.isArray(list) ? list : list.filter((r) => {
      if (!r || r.type !== 'OLE2FRAME') return true;
      const g = r.groups || [];
      const c = Ole.frameCorners(g);
      if (!c || !(c.x2 > c.x1) || !(c.y2 > c.y1)) return true;
      const pic = Ole.framePicture(g);
      if (!pic) return true;
      const f = (code) => { const q = g.find((x) => +x[0] === code); return q ? q[1] : undefined; };
      const e = { type: 'image', x: c.x1, y: c.y1, w: c.x2 - c.x1, h: c.y2 - c.y1, rot: 0, src: Ole.dataUrl(pic), name: 'OLE picture', layer: String(f(8) != null ? f(8) : '0') };
      const col = f(62); if (col != null && +col > 0 && +col < 256) e.color = +col;
      const h = f(5); if (h) e._dxfHandle = String(h);
      raw.ole = raw.ole || {};
      const key = 'o' + Object.keys(raw.ole).length;
      raw.ole[key] = { type: r.type, groups: g, owner: r.owner };
      e._oleKey = key;
      put(e, r);
      e._oleSig = Ole.frameSig(e);   // after put: a paper-space picture is shifted onto its sheet first
      return false;
    }));
    if (Array.isArray(raw.entities)) raw.entities = take(raw.entities, (e) => { e.id = nd.nextId++; nd.entities.push(e); });
    // a picture inside a block is part of the block: it shows in the Block Editor and moves with the block
    for (const def of Object.values(nd.blocks || {})) if (def && Array.isArray(def.raw)) def.raw = take(def.raw, (e) => { (def.ents = def.ents || []).push(e); });
    // a picture on a paper-space sheet belongs to its layout, like every other paper-space object
    const lays = nd.layouts || [];
    if (lays.length) raw.paper = take(raw.paper, (e, r) => {
      const own = String(r.owner || '').toUpperCase();
      const L = lays.find((x) => x.dxfRec && String(x.dxfRec).toUpperCase() === own) || lays[0];
      if (L.dxfShift) { e.x += L.dxfShift.x || 0; e.y += L.dxfShift.y || 0; }
      e.id = nd.nextId++; (L.ents = L.ents || []).push(e);
    });
  }
  function loadText(name, text, shownName, path) {
    droppedBadObjects = 0; oddBlocks = null;
    try {
      let nd, xrefNote = null;
      let cut = false;
      if (/\.dxf$/i.test(name)) {
        const fault = IO.dxfFault(text); if (fault && fault.bad) throw new Error(fault.bad); cut = !!fault;
        const res = IO.fromDXF(text);
        if (res.droppedBad) log(`${res.droppedBad} damaged object(s) with invalid numbers were left out of this drawing.`, 'err');
        nd = { layers: res.layers, entities: [], blocks: res.blocks || {}, currentLayer: '0', nextId: 1 };
        if (res.dimStyles && Object.keys(res.dimStyles).length) nd.dimStyles = res.dimStyles;
        if (res.textStyles && Object.keys(res.textStyles).length) nd.textStyles = res.textStyles;
        Object.assign(nd, Units.fromHeader(res.units, res.header));
        if (res.header && res.header.$CLAYER && res.layers.some((l) => l.name === res.header.$CLAYER)) nd.currentLayer = res.header.$CLAYER;
        if (res.header && +res.header.$LTSCALE > 0) nd.ltScale = +res.header.$LTSCALE;
        if (res.header && +res.header.$CELTSCALE > 0) nd.curLtScale = +res.header.$CELTSCALE;
        // how the drawing shows its points (dimension definition points are POINT objects): dots for PDMODE 0
        if (res.header && res.header.$PDMODE != null && isFinite(+res.header.$PDMODE)) { S.pdmode = +res.header.$PDMODE; if (+res.header.$PDSIZE > 0) S.pdsize = +res.header.$PDSIZE; }
        if (res.linetypes && Object.keys(res.linetypes).length) nd.linetypes = res.linetypes;
        nd.dxfMeta = { header: res.header || {}, headerCodes: res.headerCodes || {}, tableHandles: res.tableHandles || {}, linetypes: res.linetypes || {} };
        if (res.raw) nd.dxfRaw = res.raw;
        for (const e of res.entities) nd.entities.push({ ...e, id: nd.nextId++ });
        if ((res.paper && res.paper.length) || (res.raw && res.raw.paper && res.raw.paper.length)) {
          // every AutoCAD layout keeps its own tab, name and sheet (they were merged into one before)
          const pls = (res.paperLayouts || []).filter((L, k, a) => L.name && a.findIndex((x) => x.name === L.name) === k);
          nd.layouts = pls.length > 1 || (pls.length === 1 && pls[0].ents.length === res.paper.length)
            ? pls.map((L) => { const o = L.ents.length ? paperLayout(L.ents, nd, L.name, L.inch) : newLayout(L.name); if (L.rec) o.dxfRec = L.rec; return o; })
            : [paperLayout(res.paper, nd), newLayout('Layout2')];
          if (nd.layouts.length < 2) nd.layouts.push(newLayout(nd.layouts.some((L) => L.name === 'Layout2') ? 'Layout3' : 'Layout2'));
        }
        adoptRawOle(nd);
        if (res.xrefs && res.xrefs.length) {
          const list = res.xrefs.map((x) => `${x.name}${x.path ? ` (${x.path})` : ''}`).join(', ');
          xrefNote = `This drawing references ${res.xrefs.length} external drawing(s) that are not inside the file: ${list}. Use XATTACH to attach them, or bind them (XREF > Bind) in the program that made the drawing before exporting.`;
        }
      } else if (/\.dwg$/i.test(name)) {
        log('DWG files open in the Cadora desktop app, or convert them to DXF with the free ODA File Converter first.', 'err');
        return;
      } else {
        const j = JSON.parse(text);
        if (!Array.isArray(j.entities) || !Array.isArray(j.layers)) throw new Error('Not a Cadora drawing');
        let maxId = 0;   // a loop: spreading 100 000+ ids into Math.max overflows the call stack
        for (const e of j.entities) if (e && (e.id || 0) > maxId) maxId = e.id;
        for (const L of j.layouts || []) for (const e of (L && L.ents) || []) if (e && (e.id || 0) > maxId) maxId = e.id;
        nd = { ...j, blocks: j.blocks || {}, currentLayer: j.currentLayer || '0', nextId: Math.max(j.nextId || 0, maxId + 1) };
        nd.app = undefined; nd.version = undefined;
        adoptRawLeaders(nd);
        adoptRawOle(nd);
      }
      if (cmd) cancelCommand();
      openInNewTab(nd, (shownName || name).replace(/\.(wcad\.json|json|dxf|dwg)$/i, ''), path || null, false);
      if (window.CadoraUX) {
        CadoraUX.closeStartTab();
        CadoraUX.recordRecentDoc(shownName || name, path || null);
        CadoraUX.logActivity('Opened File', shownName || name);
      }
      { const ver = (nd.dxfMeta && nd.dxfMeta.header.$ACADVER) || '', ext = (/\.(dwg|dxf)$/i.exec(shownName || name) || [])[1], T = ext && SAVE_TYPES.filter((t) => t.ext === ext.toLowerCase()), same = T && T.find((t) => (t.ver === '2000' ? 'AC1015' : t.ver) === ver); /* not R12: it cannot hold what is drawn here */ if (same) tabs[activeTab].saveFmt = same.id; else if (T && ver) log(`${shownName || name} is in an old version of the format (${{ AC1006: 'R10', AC1009: 'R12', AC1012: 'R13', AC1014: 'R14' }[ver] || ver}). Save makes it a ${(T[0].ext === 'dxf' ? T.find((t) => t.id === 'dxf2000') : T[0]).label.replace(/ \(.*$/, '')}.`, 'muted'); }
      log(`Opened ${shownName || name}: ${doc.entities.length} objects, ${doc.layers.length} layers, ${Object.keys(doc.blocks).length} blocks.`);
      if (Units.of() !== 'mm') log(`This drawing is in ${Units.NAME[Units.of()]}. If that is not so, set its unit with UNITS: paper sizes, weights and 3D files follow it.`, 'muted');
      if (cut) log(`This file ends too early: it was cut off when it was saved or copied. ${doc.entities.length} object(s) could be read, others are missing. Look for an older copy (${/\.dwg$/i.test(shownName || '') ? '.bak' : 'the .bak file beside it'}), and do not save over the original.`, 'err');
      if (xrefNote) log(xrefNote, 'err');
      if (droppedBadObjects) log(`${droppedBadObjects} damaged object(s) (missing or invalid numbers) were left out of this drawing.`, 'err');
      if (oddBlocks && oddBlocks.loops.length) log(`${oddBlocks.loops.length === 1 ? 'A block' : oddBlocks.loops.length + ' blocks'} in this file contained ${oddBlocks.loops.length === 1 ? 'itself' : 'themselves'} (${oddBlocks.loops.slice(0, 5).join(', ')}): the reference that closed the ring was taken out.`, 'err');
      if (oddBlocks && oddBlocks.heavy.length) log(`Blocks nested in one another stand for more than 3 million objects (${oddBlocks.heavy.slice(0, 5).join(', ')}${oddBlocks.heavy.length > 5 ? ' …' : ''}). They are kept, but shown as a point only.`, 'err');
    } catch (err) {
      console.error(err); log('Could not open file: ' + err.message, 'err');
    }
  }
  $('#fileInput').onchange = (ev) => {
    const f = ev.target.files[0];
    ev.target.value = '';
    if (!f) return;
    if (/\.dwg$/i.test(f.name)) {
      loadDWG(f);
      return;
    }
    if (/\.(step|stp)$/i.test(f.name) && window.importSTEPFile) { window.importSTEPFile(f); return; }
    if (/\.pdf$/i.test(f.name) && window.CadoraPlus2) { f.arrayBuffer().then((b) => window.Pdf3D.open(new Uint8Array(b), f.name)); return; }
    const rd = new FileReader();
    rd.onload = () => loadText(f.name, String(rd.result));
    rd.readAsText(f);
  };

  async function openDWGBytes(name, bytes, path) {
    log(`Reading ${name}…`, 'muted');
    try {
      const dxfText = await DWG.toDXF(bytes);
      loadText(name.replace(/\.dwg$/i, '.dxf'), dxfText, name, path);
      log(`Opened DWG (built-in converter): ${path || name}.`, 'muted');
    } catch (err) {
      log(`Could not open ${name}: ${err.message || err}`, 'err');
    }
  }
  async function downloadDWG() {
    try {
      const bytes = await DWG.fromDXF(IO.toDXF2000(doc));
      const n = fileName; IO.deliver(n + '.dwg', new Blob([bytes], { type: 'application/acad' }), 'application/acad', () => log(`Saved ${n}.dwg (DWG 2018 format).`));
    } catch (err) {
      console.error(err);
      log('Could not write DWG: ' + (err.message || err), 'err');
    }
  }
  function loadDWG(file) {
    file.arrayBuffer()
      .then((b) => openDWGBytes(file.name, new Uint8Array(b)))
      .catch((err) => log(`Could not read ${file.name}: ${(err && err.message) || err}`, 'err'));
  }

  /* Drag & drop files onto the drawing area */
  const vp = $('#viewport');
  vp.addEventListener('dragover', (ev) => { ev.preventDefault(); ev.dataTransfer.dropEffect = 'copy'; vp.classList.add('drop-hover'); });
  vp.addEventListener('dragleave', (ev) => { if (!vp.contains(ev.relatedTarget)) vp.classList.remove('drop-hover'); });
  vp.addEventListener('drop', (ev) => { ev.preventDefault(); vp.classList.remove('drop-hover'); openDropped([...ev.dataTransfer.files]); });
  function openDropped(list) {
    const files = list.filter((f) => /\.(dxf|dwg|json|step|stp|pdf|png|jpe?g|webp|bmp)$/i.test(f.name));
    if (!files.length) { log('Drop a .dwg, .dxf, .step, .pdf or .json file to open it, or a picture of a drawing to trace it.', 'muted'); return; }
    for (const f of files) {
      if (/\.dwg$/i.test(f.name)) { loadDWG(f); continue; }
      if (/\.(step|stp)$/i.test(f.name) && window.importSTEPFile) { window.importSTEPFile(f); continue; }
      if (/\.pdf$/i.test(f.name) && window.CadoraPlus2) { f.arrayBuffer().then((b) => window.Pdf3D.open(new Uint8Array(b), f.name)); continue; }
      if (/\.(png|jpe?g|webp|bmp)$/i.test(f.name)) { f.arrayBuffer().then((b) => window.TraceImage.open({ bytes: new Uint8Array(b), name: f.name })); continue; }
      const rd = new FileReader();
      rd.onload = () => loadText(f.name, String(rd.result));
      rd.readAsText(f);
    }
  }

  /* ================================ Ribbon & chrome ================================ */
  $('#ribbonTabs').addEventListener('click', (ev) => {
    const b = ev.target.closest('.rtab'); if (!b) return;
    const was = b.classList.contains('active');
    $$('.rtab').forEach((x) => x.classList.toggle('active', x === b));
    $$('.rpage').forEach((p) => p.classList.toggle('active', p.dataset.page === b.dataset.tab));
    if ($('#ribbon').classList.contains('min') && !was) $('#ribbon').classList.add('peek');
  });
  $('#ribbonTabs').addEventListener('dblclick', () => { $('#ribbon').classList.toggle('min'); $('#ribbon').classList.remove('peek'); resize(); });
  /* Ribbon minimise cycle: full -> panel titles -> tabs only -> hidden -> full */
  const RIBBON_STATES = ['', 'min1', 'min', 'off'];
  const ribbonState = () => { const rb = $('#ribbon'); return RIBBON_STATES.find((c) => (c ? rb.classList.contains(c) : !rb.classList.contains('min') && !rb.classList.contains('min1') && !rb.classList.contains('off'))) || ''; };
  const setRibbonState = (st) => {
    const rb = $('#ribbon');
    rb.classList.remove('min', 'min1', 'off', 'peek');
    if (st) rb.classList.add(st);
    S.ribbonState = st;
    resize();
  };
  $('#ribbonMin').onclick = () => setRibbonState(RIBBON_STATES[(RIBBON_STATES.indexOf(ribbonState()) + 1) % RIBBON_STATES.length]);

  function runUiCmd(c) {
    hideMenus();
    rec(c);
    const n = c.split(':')[0], look = { BOLD: 'bold', ITALIC: 'italic', UNDERLINE: 'underline', OVERLINE: 'overline', STRIKETHROUGH: 'strike' }[n];
    if (textEd && look) { window.WebCAD.textEdit.toggle(look); return; }      // the words marked in the text editor
    if (textEd && n === 'SYMBOL') { SymbolPanel.toggle(true); return; }
    if (cmd && viewCommand(c)) { /* the running command goes on */ }
    else if (IMMEDIATE[n] && !c.includes(':')) { if (cmd) cancelCommand(); IMMEDIATE[n][0](); }
    else startCommand(c);
    if (!document.activeElement || document.activeElement === document.body || document.activeElement.tagName === 'BUTTON') cmdInput.focus({ preventScroll: true });
  }
  document.addEventListener('mousedown', (ev) => { if (ev.target.closest && ev.target.closest('.rb-lk')) ev.preventDefault(); });
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-cmd]');
    if (b && !b.closest('#ribbonBody .rb-arrow')) { ev.preventDefault(); runUiCmd(b.dataset.cmd); }
  });

  /* split buttons & panel drop-down drawers */
  const splitMenu = $('#splitMenu'), panelDrawer = $('#panelDrawer');
  let drawerOwner = null;
  $('#ribbonBody').addEventListener('click', (ev) => {
    const more = ev.target.closest('.rp-more');
    if (more) {
      ev.stopPropagation();
      const wasOpen = panelDrawer.style.display === 'block' && drawerOwner === more;
      hideMenus();
      if (wasOpen) { drawerOwner = null; return; }
      drawerOwner = more;
      const items = JSON.parse(more.dataset.drawer || '[]');
      panelDrawer.innerHTML = `<div class="drawer-grid">${items.map((it) => `<button type="button" class="drawer-btn" data-cmd="${esc(it.cmd)}" data-tip="${esc(it.tip || '')}" data-name="${esc(it.label)}">${UI.svg(it.icon)}<span>${esc(it.label)}</span></button>`).join('')}</div>`;
      panelDrawer.style.display = 'block';
      const panel = more.closest('.rpanel') || more;
      const pr = panel.getBoundingClientRect(), dr = panelDrawer.getBoundingClientRect();
      panelDrawer.style.left = Math.max(4, Math.min(pr.left, innerWidth - dr.width - 4)) + 'px';
      panelDrawer.style.top = Math.min(pr.bottom + 2, innerHeight - dr.height - 4) + 'px';
      return;
    }
    const arrow = ev.target.closest('.rb-arrow'); if (!arrow) return;
    ev.stopPropagation();
    const wrap = arrow.closest('.rb-split');
    const items = JSON.parse(wrap.dataset.split);
    showMenu(splitMenu, items.map((it) => ({ label: it.label, icon: it.icon, fn: () => {
      const main = wrap.querySelector('[data-cmd]');
      main.dataset.cmd = it.cmd; main.dataset.tip = it.tip;
      main.querySelector('svg').outerHTML = UI.svg(it.icon);
      runUiCmd(it.cmd);
    } })), arrow.getBoundingClientRect().left, wrap.getBoundingClientRect().bottom + 2);
  });

  /* rich tooltips */
  const rich = $('#richTip');
  let richTimer = null;
  document.addEventListener('mouseover', (ev) => {
    const b = ev.target.closest('[data-tip]');
    clearTimeout(richTimer);
    if (!b) { rich.style.display = 'none'; return; }
    richTimer = setTimeout(() => {
      const name = b.dataset.name || '';
      const c = (b.dataset.cmd || '').split(':')[0];
      const aliases = Object.entries(Commands.aliases).filter(([, v]) => v === c).map(([a]) => a);
      rich.innerHTML = `<div class="rt-title">${esc(name)}</div><div class="rt-desc">${esc(b.dataset.tip)}</div>${c ? `<div class="rt-cmd">${UI.svg('cmdline')} ${c}${aliases.length ? ` &nbsp;(${aliases.slice(0, 3).join(', ')})` : ''}</div>` : ''}`;
      rich.style.display = 'block';
      const r = b.getBoundingClientRect();
      rich.style.left = Math.min(r.left, innerWidth - rich.offsetWidth - 6) + 'px';
      rich.style.top = Math.min(r.bottom + 6, innerHeight - rich.offsetHeight - 6) + 'px';
    }, 650);
  });
  const hideRichTip = () => { clearTimeout(richTimer); rich.style.display = 'none'; };
  document.addEventListener('pointerdown', hideRichTip, true);
  document.addEventListener('mouseleave', hideRichTip);
  window.addEventListener('blur', hideRichTip);
  canvas.addEventListener('pointerenter', hideRichTip);

  /* application menu */
  $('#appBtn').onclick = (ev) => {
    ev.stopPropagation();
    const m = $('#appMenu');
    const open = !m.classList.contains('open');
    hideMenus();
    if (open) {
      $('#amRecent').innerHTML = recentCmds.length
        ? recentCmds.map((c) => `<div class="am-recent" data-cmd="${c}">${UI.svg('cmdline')}<span>${c}</span></div>`).join('')
        : '<div class="muted small" style="padding:8px">Commands you use will appear here.</div>';
      m.classList.add('open');
      if (window.WebCADDesktop) window.WebCADDesktop.recent().then((list) => {
        if (!list.length) return;
        const base = (p) => p.split('/').pop().split(String.fromCharCode(92)).pop();
        $('#amRecent').insertAdjacentHTML('afterbegin', '<div class="am-head" style="margin-top:0">Recent Documents</div>' + list.map((p) => `<div class="am-recent am-doc" data-path="${esc(p)}">${UI.svg('open')}<span title="${esc(p)}">${esc(base(p))}</span></div>`).join('') + '<div class="am-head">Recent Commands</div>');
        $$('#amRecent .am-doc').forEach((d) => { d.onclick = () => { $('#appMenu').classList.remove('open'); window.WebCADDesktop.open(d.dataset.path); }; });
      });
    }
  };
  $('#appMenu').addEventListener('click', (ev) => { if (ev.target.closest('[data-cmd]')) $('#appMenu').classList.remove('open'); });

  /* search box */
  const search = $('#search'), sres = $('#searchResults');
  search.addEventListener('input', () => {
    const q = search.value.trim().toUpperCase();
    if (!q) { sres.style.display = 'none'; return; }
    const hits = getACSource().filter((it) => it.name.includes(q) || it.aliases.includes(q) || it.desc.toUpperCase().includes(q)).slice(0, 8);
    sres.innerHTML = hits.length ? hits.map((it) => `<div class="ac" data-cmd="${it.name}"><b>${it.name}</b><span class="ad">${esc(it.desc)}</span></div>`).join('') : '<div class="ac muted">No matching commands</div>';
    sres.style.display = 'block';
  });
  search.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') { const f = sres.querySelector('[data-cmd]'); if (f) { search.value = ''; sres.style.display = 'none'; runUiCmd(f.dataset.cmd); } }
  });
  sres.addEventListener('click', () => { search.value = ''; sres.style.display = 'none'; });
  search.addEventListener('blur', () => setTimeout(() => { sres.style.display = 'none'; }, 200));

  /* Orientation Cube & nav bar */
  $('#viewcube').addEventListener('click', (ev) => { if (ev.target.closest('.vc-face, .vc-home')) zoomExtents(); });
  $('#cmdHistToggle').onclick = () => showHistory();
  $('#cmdBar').addEventListener('click', (ev) => {
    if (ev.target.closest('button, #prompt a')) return;
    cmdInput.focus();   // the history opens only from its own button or F2, never by just clicking or typing here
  });
  cv.addEventListener('pointerdown', () => { if (histEl.classList.contains('expanded')) showHistory(false); });
  $('#cmdWrap').addEventListener('mouseenter', () => { cmdMini.hover = true; syncCmdMini(); });
  $('#cmdWrap').addEventListener('mouseleave', () => { cmdMini.hover = false; syncCmdMini(); });
  $('#cmdMini').onclick = () => { $('#cmdWrap').classList.remove('mini'); cmdInput.focus(); syncCmdMini(); };
  $('#cmdRecent').onclick = (ev) => {
    ev.stopPropagation();
    const items = recentCmds.length ? recentCmds.map((c) => ({ label: c, icon: 'cmdline', fn: () => startCommand(c) })) : [{ label: 'No recent commands', disabled: true, fn: () => {} }];
    const r = ev.currentTarget.getBoundingClientRect();
    showMenu(splitMenu, items, r.left, r.top - 8 - items.length * 28);
  };
  $('#cmdClose').onclick = () => toggle('cmdLine');

  /* ================================ Groups ================================ */
  function groupMembers(id) {
    const out = new Set([id]);
    if (!S.pickGroups && S.pickGroups !== undefined) return [...out];
    for (const ids of Object.values(doc.groups || {})) if (ids.includes(id)) ids.forEach((x) => { if (byId(x)) out.add(x); });
    return [...out];
  }

  /* ================================ Images ================================ */
  const imgCache = new Map();
  function imageFor(src) {
    if (!src) return null;
    let img = imgCache.get(src);
    if (!img) { img = new Image(); img.onload = () => render(); img.src = src; imgCache.set(src, img); }
    return img;
  }
  const jpegCache = new Map();
  function imageData(src) {
    if (jpegCache.has(src)) return jpegCache.get(src);
    const img = imageFor(src);
    if (!img || !img.complete || !img.naturalWidth) return null;
    const c = document.createElement('canvas');
    const scale = Math.min(1, 2400 / Math.max(img.naturalWidth, img.naturalHeight));
    c.width = Math.max(1, Math.round(img.naturalWidth * scale)); c.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    const url = c.toDataURL('image/jpeg', 0.9);
    const bin = atob(url.split(',')[1]);
    const data = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) data[i] = bin.charCodeAt(i);
    const r = { data, w: c.width, h: c.height, url };
    jpegCache.set(src, r);
    return r;
  }
  function pickFile(accept, asDataURL, cb) {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = accept;
    inp.onchange = () => {
      const f = inp.files[0]; if (!f) return;
      const rd = new FileReader();
      rd.onload = () => cb(f, rd.result);
      if (asDataURL) rd.readAsDataURL(f); else rd.readAsText(f);
    };
    inp.click();
  }
  function imageAttach() {
    pickFile('image/png,image/jpeg,image/gif,image/webp,image/bmp', true, (f, url) => {
      const img = new Image();
      img.onload = () => {
        const ratio = img.naturalHeight / img.naturalWidth;
        runGen('IMAGEATTACH', (function* () {
          const p = yield { type: 'point', prompt: `Specify insertion point for "${f.name}"` };
          if (!p || typeof p.x !== 'number') return;
          const defW = (extents(ents()) ? Math.max(10, (extents(ents()).x2 - extents(ents()).x1) / 3) : 100);
          api.preview = (c) => { const w = Math.max(G.dist(p, c), 1e-6); return [{ type: 'pline', closed: true, pts: [p, P(p.x + w, p.y), P(p.x + w, p.y + w * ratio), P(p.x, p.y + w * ratio)] }]; };
          const w = yield { type: 'distance', prompt: `Specify width <${len(defW)}>`, base: p, default: defW };
          if (typeof w !== 'number' || w <= 0) return;
          api.add({ type: 'image', x: p.x, y: p.y, w, h: w * ratio, rot: 0, src: url, name: f.name });
          log(`Image "${f.name}" attached (${img.naturalWidth}×${img.naturalHeight} px).`);
        })());
      };
      img.src = url;
    });
  }
  function xAttach() {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = '.dwg,.dxf,.json';
    inp.onchange = async () => {
      const f = inp.files[0]; if (!f) return;
      try {
        if (/\.dwg$/i.test(f.name)) {
          // the built-in converter turns the DWG into DXF text, which is then attached like any other DXF
          if (typeof DWG === 'undefined' || !DWG.toDXF) { log('DWG support is not available in this build.', 'err'); return; }
          log(`Reading ${f.name}…`, 'muted');
          attachFrom(f, await DWG.toDXF(new Uint8Array(await f.arrayBuffer())), true);
        }
        else attachFrom(f, await f.text(), /\.dxf$/i.test(f.name));
      } catch (err) { log(`Could not read ${f.name}: ${err.message || err}`, 'err'); }
    };
    inp.click();
  }
  function attachFrom(f, text, isDxf) {
    {
      let src;
      try {
        if (isDxf) src = IO.fromDXF(text, { dimBlocks: true });   // an attached drawing keeps AutoCAD's own dimension pictures
        else {
          const j = JSON.parse(text);
          if (!j || typeof j !== 'object' || Array.isArray(j)) throw new Error('Not a Cadora drawing');
          const bl = j.blocks && typeof j.blocks === 'object' && !Array.isArray(j.blocks) ? j.blocks : {};
          src = { entities: Array.isArray(j.entities) ? j.entities : [], blocks: bl, layers: Array.isArray(j.layers) ? j.layers : [], units: j.units };
        }
      } catch (err) { log('Could not read the file: ' + err.message, 'err'); return; }
      if (!src || typeof src !== 'object') { log('Could not read the file: empty drawing.', 'err'); return; }
      if (!Array.isArray(src.entities)) src.entities = [];
      if (!src.blocks || typeof src.blocks !== 'object' || Array.isArray(src.blocks)) src.blocks = {};
      if (!Array.isArray(src.layers)) src.layers = [];
      const base = f.name.replace(/\.(wcad\.json|json|dxf|dwg)$/i, '').replace(/[<>/\\":;?*|=`,]/g, '_');
      let name = base, n = 1;
      while (doc.blocks[name]) name = `${base}(${++n})`;
      const prefix = name + '|';
      const blocks = { ...doc.blocks };
      const ren = (e) => (e.type === 'insert' ? { ...e, name: prefix + e.name } : e);
      for (const [bn, def] of Object.entries(src.blocks)) {
        if (!def || typeof def !== 'object') continue;
        blocks[prefix + bn] = { base: def.base || P(0, 0), ents: (Array.isArray(def.ents) ? def.ents : []).map(ren) };
      }
      const own = Ent.sized(src.entities, Units.factor(src.units)); if (own !== src.entities) log(`${f.name} is in ${Units.NAME[src.units]}, this drawing in ${Units.NAME[Units.of()]}: it was scaled to its real size.`);
      blocks[name] = { base: P(0, 0), ents: own.map((e) => { const t = ren({ ...e }); delete t.id; return t; }), xref: f.name };
      for (const l of src.layers) if (l && typeof l === 'object' && l.name && !doc.layers.some((x) => x.name === l.name)) doc.layers.push(newLayer(l.name, l.color || 7));
      doc.blocks = blocks;
      runGen('XATTACH', (function* () {
        api.preview = (c) => [{ type: 'insert', name, x: c.x, y: c.y, sx: 1, sy: 1, rot: 0 }];
        const p = yield { type: 'point', prompt: `Specify insertion point for "${f.name}" <0,0>`, default: P(0, 0) };
        const at = p && typeof p.x === 'number' ? p : P(0, 0);
        api.add({ type: 'insert', name, x: at.x, y: at.y, sx: 1, sy: 1, rot: 0 });
        markDirty();
        log(`"${f.name}" attached as reference "${name}" (${src.entities.length} objects). It is stored in this drawing; re-attach to update it.`);
      })());
    }
  }

  /* INSERTFILE (AutoCAD Insert ▸ Block from file): load a DWG/DXF/JSON file as a named block
     definition in this drawing, then run INSERT so it can be placed/scaled/rotated like any block. */
  function insertBlockFromFile() {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = '.dwg,.dxf,.json';
    inp.onchange = async () => {
      const f = inp.files[0]; if (!f) return;
      try {
        let src;
        if (/\.dwg$/i.test(f.name)) {
          if (typeof DWG === 'undefined' || !DWG.toDXF) { log('DWG insert requires the built-in DWG converter (Cadora desktop).', 'err'); return; }
          log(`Reading ${f.name}\u2026`, 'muted');
          src = IO.fromDXF(await DWG.toDXF(new Uint8Array(await f.arrayBuffer())));
        } else if (/\.dxf$/i.test(f.name)) {
          src = IO.fromDXF(await f.text());
        } else {
          const j = JSON.parse(await f.text());
          if (!j || typeof j !== 'object' || Array.isArray(j)) throw new Error('Not a Cadora drawing');
          const bl = j.blocks && typeof j.blocks === 'object' && !Array.isArray(j.blocks) ? j.blocks : {};
          src = { entities: Array.isArray(j.entities) ? j.entities : [], blocks: bl, layers: Array.isArray(j.layers) ? j.layers : [], units: j.units };
        }
        if (!src || typeof src !== 'object') throw new Error('Empty drawing');
        if (!Array.isArray(src.entities)) src.entities = [];
        if (!src.blocks || typeof src.blocks !== 'object' || Array.isArray(src.blocks)) src.blocks = {};
        if (!Array.isArray(src.layers)) src.layers = [];
        const base = f.name.replace(/\.(wcad\.json|json|dxf|dwg)$/i, '').replace(/[<>/\\":;?*|=`,]/g, '_') || 'BLOCK';
        const blocks = { ...doc.blocks };
        const renameMap = {};
        for (const bn of Object.keys(src.blocks || {})) {
          let target = bn;
          if (blocks[target] && JSON.stringify(blocks[target]) !== JSON.stringify(src.blocks[bn])) {
            target = base + '|' + bn; let i = 1;
            while (blocks[target]) target = `${base}|${bn}(${++i})`;
          }
          renameMap[bn] = target;
        }
        const ren = (e) => (e.type === 'insert' && renameMap[e.name] ? { ...e, name: renameMap[e.name] } : e);
        for (const [bn, def] of Object.entries(src.blocks || {})) {
          const target = renameMap[bn];
          if (!target || !def || typeof def !== 'object') continue;
          if (!blocks[target]) blocks[target] = { base: def.base || P(0, 0), ents: (Array.isArray(def.ents) ? def.ents : []).map((x) => { const t = ren(Ent.clone(x)); delete t.id; return t; }), ...(def.dyn ? { dyn: def.dyn } : {}), ...(def.attribs ? { attribs: def.attribs } : {}) };
        }
        const mainEnts = Ent.sized(src.entities || [], Units.factor(src.units)).map((x) => { const t = ren(Ent.clone(x)); delete t.id; return t; });
        let name = base, i = 1;
        while (blocks[name] && JSON.stringify(blocks[name].ents) !== JSON.stringify(mainEnts)) name = `${base}(${++i})`;
        blocks[name] = { base: P(0, 0), ents: mainEnts };
        for (const l of src.layers || []) if (!doc.layers.some((x) => x.name === l.name)) doc.layers.push(newLayer(l.name, l.color || 7));
        doc.blocks = blocks;
        markDirty();
        log(`Block "${name}" loaded from ${f.name} (${mainEnts.length} objects). Specify its insertion point.`, 'muted');
        setTimeout(() => startCommand('INSERT:' + name), 0);
      } catch (err) { log(`Could not insert ${f.name}: ${err.message || err}`, 'err'); }
    };
    inp.click();
  }

  /* ================================ Layout tabs ================================ */
  function refreshLayoutTabs() {
    const box = $('#layoutTabs');
    box.innerHTML = `<button class="ltab ${space.mode === 'model' ? 'active' : ''}" data-li="-1">Model</button>` +
      doc.layouts.map((L, i) => `<button class="ltab ${space.mode !== 'model' && space.li === i ? 'active' : ''}" data-li="${i}">${esc(L.name)}</button>`).join('') +
      '<button class="ltab plus" data-li="new" title="New layout">+</button>';
    const pb = $('#spaceBtn');
    pb.textContent = space.mode === 'paper' ? 'PAPER' : 'MODEL';
    pb.title = space.mode === 'model' ? 'Model space' : 'Click to switch between model space (inside the viewport) and paper space';
    const vs = $('#vpScaleBox');
    const vp = space.mode === 'mspace' ? curVport() : (space.mode === 'paper' ? [...selection].map(byId).find((e) => e && e.type === 'vport') : null);
    vs.hidden = !vp;
    if (vp) {
      const cur = fmtScale(vp.k);
      const list = Units.scales(doc);
      $('#vpScale').innerHTML = (list.includes(cur) ? '' : `<option selected>${esc(cur)}</option>`) + list.map((s) => `<option ${s === cur ? 'selected' : ''}>${esc(s)}</option>`).join('');
      $('#vpLock').classList.toggle('on', !!vp.locked);
    }
  }
  $('#layoutTabs').addEventListener('click', (ev) => {
    const b = ev.target.closest('.ltab'); if (!b) return;
    const v = b.dataset.li;
    if (v === 'new') { newLayoutCmd(); return; }
    if (+v < 0) setSpace({ mode: 'model' }); else setSpace({ mode: 'paper', li: +v });
    cmdInput.focus();
  });
  $('#layoutTabs').addEventListener('contextmenu', (ev) => {
    ev.preventDefault();
    const b = ev.target.closest('.ltab'); if (!b || b.dataset.li === 'new' || +b.dataset.li < 0) return;
    const i = +b.dataset.li;
    showMenu($('#ctxMenu'), [
      { label: 'New Layout', fn: newLayoutCmd },
      { label: 'Rename…', fn: async () => { const n = await askText('Rename layout:', doc.layouts[i].name); if (n && n.trim()) recordChange(() => { doc.layouts[i].name = n.trim(); }); refreshLayoutTabs(); } },
      { label: 'Delete', disabled: doc.layouts.length < 2, fn: async () => { if (!(await ask(`Delete layout "${doc.layouts[i].name}"?`, 'Delete'))) return; if (space.mode !== 'model') setSpace({ mode: 'model' }); recordChange(() => { doc.layouts.splice(i, 1); }); refreshLayoutTabs(); } },
      { label: 'Page Setup…', fn: () => { setSpace({ mode: 'paper', li: i }); startCommand('PAGESETUP'); } },
      { label: 'Plot…', fn: () => { setSpace({ mode: 'paper', li: i }); openPlotDialog(); } },
    ], ev.clientX, ev.clientY);
  });
  function newLayoutCmd() {
    let n = doc.layouts.length + 1;
    while (doc.layouts.some((L) => L.name === 'Layout' + n)) n++;
    recordChange(() => { doc.layouts.push(newLayout('Layout' + n, doc)); });
    setSpace({ mode: 'paper', li: doc.layouts.length - 1 });
  }
  const PAPER_KEYS = { A4: 'ISO A4', A3: 'ISO A3', A2: 'ISO A2', A1: 'ISO A1', A0: 'ISO A0', Letter: 'ANSI A (Letter)', Tabloid: 'ANSI B (Tabloid)', C: 'ANSI C', D: 'ANSI D', E: 'ANSI E' };
  function* PAGESETUP() {
    if (space.mode === 'model') { log('Page setup applies to layouts. Click a Layout tab first.'); return; }
    const L = curLayout();
    const k = yield { type: 'keyword', prompt: `Paper size <${L.paper}>`, options: Object.keys(PAPER_KEYS) };
    const o = yield { type: 'keyword', prompt: `Orientation <${L.orient}>`, options: ['Landscape', 'Portrait'] };
    if (k && k.option) L.paper = PAPER_KEYS[k.option];
    if (o && o.option) L.orient = o.option.toLowerCase();
    L.view = null; markDirty();
    log(`${L.name}: ${L.paper}, ${L.orient}.`);
  }
  function setVpScale(str) {
    const vp = space.mode === 'mspace' ? curVport() : [...selection].map(byId).find((e) => e && e.type === 'vport');
    const k = parseScale(str);
    if (!vp || !k) return;
    recordChange(() => { const t = byIdAny(vp.id); if (t) t.k = k; });
    syncMap(); refreshLayoutTabs(); render();
  }
  const byIdAny = (id) => doc.entities.find((e) => e.id === id) || doc.layouts.flatMap((L) => L.ents).find((e) => e.id === id);
  $('#vpScale').onchange = (ev) => setVpScale(ev.target.value);
  $('#vpLock').onclick = () => {
    const vp = space.mode === 'mspace' ? curVport() : [...selection].map(byId).find((e) => e && e.type === 'vport');
    if (!vp) return;
    recordChange(() => { const t = byIdAny(vp.id); t.locked = !t.locked; });
    refreshLayoutTabs();
  };
  $('#spaceBtn').onclick = () => {
    if (space.mode === 'model') return;
    if (space.mode === 'mspace') setSpace({ mode: 'paper', li: space.li });
    else { const v = curLayout().ents.find((e) => e.type === 'vport'); if (v) setSpace({ mode: 'mspace', li: space.li, vid: v.id }); }
  };

  /* ---- plotting layouts ---- */
  function layoutItems(L) {
    const items = [];
    const px = proxyEnts(), model = plotItems(px.length ? [...px, ...doc.entities] : doc.entities);
    for (const vp of L.ents) {
      if (vp.type !== 'vport' || !isVisible(vp)) continue;
      const u = sheetMM(L), k = vp.k, w = vp.x2 - vp.x1, h = vp.y2 - vp.y1;
      const map = { k: k * u, tx: ((vp.x1 + vp.x2) / 2 - vp.cx * k) * u, ty: ((vp.y1 + vp.y2) / 2 - vp.cy * k) * u, clip: { x1: vp.x1 * u, y1: vp.y1 * u, x2: vp.x2 * u, y2: vp.y2 * u },
        area: { x1: vp.cx - w / 2 / k, y1: vp.cy - h / 2 / k, x2: vp.cx + w / 2 / k, y2: vp.cy + h / 2 / k } };
      for (const it of model) items.push({ ...it, vp: map, af: k > 0 ? 1 / k : 1 });
    }
    for (const it of plotItems([...proxyEnts(layoutRaw(L)), ...L.ents.filter((e) => e.type !== 'vport' || !e.noPlotFrame)])) items.push({ ...it, af: 1 });
    return items;
  }
  function layoutGeom(L, o) {
    const [aw, ah] = paperSize(L), k = sheetMM(L), pw = aw * k, ph = ah * k;
    return { area: { x1: 0, y1: 0, x2: aw, y2: ah }, k, ox: 0, oy: 0, pw, ph, clip: { x1: 0, y1: 0, x2: pw, y2: ph }, mono: o.mono, gray: o.gray, plotLw: o.plotLw, ltScale: S.ltScale, ctb: window.CadoraPlus5 ? CadoraPlus5.resolvePlotStyle(o.ctb) : null, stamp: plotStamp(o, L.name, L.paper) };
  }
  const currentPlotItems = () => { if (space.mode !== 'model') return layoutItems(curLayout()); const px = proxyEnts(); return plotItems(px.length ? [...px, ...doc.entities] : doc.entities); };
  /* ================= Sheet Set Manager: the layouts as numbered sheets of one set ================= */
  const sheetSet = () => (doc.sheetSet = doc.sheetSet || { name: fileName || 'Sheet Set', company: '', drawnBy: '', prefix: 'S-' });
  const sheetNo = (L, i) => L.sheetNo || `${sheetSet().prefix || ''}${String(i + 1).padStart(2, '0')}`;
  const sheetTitle = (L) => L.sheetTitle || L.name;
  /* fill the title blocks: TITLE, DWGNO and SHEET always, COMPANY / DRAWN when the set has them */
  function updateTitleBlocks() {
    const ss = sheetSet(), n = doc.layouts.length;
    let k = 0;
    doc.layouts.forEach((L, i) => {
      for (const e of L.ents) {
        if (e.type !== 'insert' || !doc.blocks[e.name] || !doc.blocks[e.name].ents.some((q) => q.type === 'attdef' && q.tag === 'TITLE')) continue;
        const a = { ...(e.attribs || {}) };
        a.TITLE = sheetTitle(L); a.DWGNO = sheetNo(L, i); a.SHEET = `${i + 1} / ${n}`;
        if (ss.company) a.COMPANY = ss.company;
        if (ss.drawnBy) a.DRAWN = ss.drawnBy;
        const vp = L.ents.find((q) => q.type === 'vport');
        if (vp && vp.k > 0) a.SCALE = fmtScale(vp.k, L);
        e.attribs = a; k++;
      }
    });
    return k;
  }
  function newSheet(title, num) {
    const ss = sheetSet(), i = doc.layouts.length;
    const L = newLayout('', doc);
    const u = sheetMM(L), size = u === 1 ? 'A3' : 'B', [W0, H0] = Commands.SHEETS[size];
    L.paper = Commands.paperName(size); L.orient = 'landscape'; L.init = true;
    L.sheetNo = num || `${ss.prefix || ''}${String(i + 1).padStart(2, '0')}`;
    L.sheetTitle = title || `Sheet ${i + 1}`;
    L.name = `${L.sheetNo} ${L.sheetTitle}`;
    const name = `TITLEBLOCK-${size}`;
    if (!doc.blocks[name]) doc.blocks = { ...doc.blocks, [name]: Commands.titleBlockDef(size) };
    const vp = addViewportTo(L, { x1: 25 / u, y1: 52 / u, x2: (W0 - 15) / u, y2: (H0 - 15) / u });
    const STD = [10, 5, 2, 1, 1 / 2, 1 / 5, 1 / 10, 1 / 20, 1 / 25, 1 / 50, 1 / 100, 1 / 200, 1 / 250, 1 / 500, 1 / 1000, 1 / 2000, 1 / 5000, 1 / 10000];
    const std = Units.imperial(doc) ? Units.scales(doc).map((s) => Units.scale(s)).sort((a, b) => b - a) : STD;
    vp.k = std.map((r) => r * vpUnit(L)).find((k) => k <= vp.k * 1.0001) || vp.k;   // largest standard scale that still fits
    L.ents.push({ type: 'insert', name, x: 0, y: 0, sx: 1 / u, sy: 1 / u, rot: 0, attribs: {}, id: doc.nextId++, layer: doc.currentLayer });
    doc.layouts.push(L);
    return L;
  }
  function sheetListTable(at) {
    const rows = doc.layouts.map((L, i) => [sheetNo(L, i), sheetTitle(L)]);
    const u = sheetMM(curLayout()), th = 2.5 / u, rh = th * 2.2;
    return { type: 'table', x: at.x, y: at.y, cols: [30 / u, 110 / u], rows: [rh * 1.2, rh, ...rows.map(() => rh)], cells: [['SHEET LIST', ''], ['Number', 'Title'], ...rows], th, titleRow: true, style: S.textStyle };
  }
  function openSheetSet() {
    const ss = sheetSet();
    const wrap = document.createElement('div');
    wrap.className = 'askbox-wrap';
    const paint = () => {
      const rows = doc.layouts.map((L, i) => `<tr data-i="${i}"><td>${i + 1}</td><td><input class="ss-no" value="${esc(sheetNo(L, i))}"></td><td><input class="ss-title" value="${esc(sheetTitle(L))}"></td><td>${esc(L.paper || '')}</td>
        <td class="ss-act"><button class="btn" data-a="open" title="Open this sheet">Open</button><button class="btn" data-a="up" title="Move up" ${i ? '' : 'disabled'}>▲</button><button class="btn" data-a="down" title="Move down" ${i < doc.layouts.length - 1 ? '' : 'disabled'}>▼</button><button class="btn" data-a="del" title="Remove this sheet" ${doc.layouts.length > 1 ? '' : 'disabled'}>✕</button></td></tr>`).join('');
      wrap.innerHTML = `<div class="askbox ssm"><div class="askbox-title">Sheet Set Manager</div>
        <div class="ss-props"><label>Sheet set <input id="ssName" value="${esc(ss.name || '')}"></label><label>Company <input id="ssCompany" value="${esc(ss.company || '')}"></label><label>Drawn by <input id="ssDrawn" value="${esc(ss.drawnBy || '')}"></label><label>Number prefix <input id="ssPrefix" value="${esc(ss.prefix || '')}" style="width:5em"></label></div>
        <div class="ss-list"><table><thead><tr><th>#</th><th>Number</th><th>Title</th><th>Paper</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
        <div class="askbox-btns"><button class="btn" data-a="new">New Sheet</button><button class="btn" data-a="renum">Renumber</button><button class="btn" data-a="list">Insert Sheet List</button><button class="btn" data-a="publish">Publish All…</button><span style="flex:1"></span><button class="btn primary" data-a="ok">OK</button></div></div>`;
    };
    const readFields = () => {
      ss.name = wrap.querySelector('#ssName').value.trim(); ss.company = wrap.querySelector('#ssCompany').value.trim();
      ss.drawnBy = wrap.querySelector('#ssDrawn').value.trim(); ss.prefix = wrap.querySelector('#ssPrefix').value;
      wrap.querySelectorAll('tbody tr').forEach((tr) => {
        const L = doc.layouts[+tr.dataset.i]; if (!L) return;
        L.sheetNo = tr.querySelector('.ss-no').value.trim(); L.sheetTitle = tr.querySelector('.ss-title').value.trim();
        L.name = `${L.sheetNo} ${L.sheetTitle}`.trim() || L.name;
      });
    };
    const apply = (fn) => { recordChange(() => { readFields(); if (fn) fn(); updateTitleBlocks(); }); refreshLayoutTabs(); paint(); render(); };
    wrap.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-a]'); if (!b) return;
      const a = b.dataset.a, tr = b.closest('tr'), i = tr ? +tr.dataset.i : -1;
      if (a === 'ok') { apply(); wrap.remove(); render(); log(`Sheet set "${ss.name}": ${doc.layouts.length} sheet(s), title blocks updated.`); return; }
      if (a === 'open') { apply(); wrap.remove(); setSpace({ mode: 'paper', li: i }); return; }
      if (a === 'up' || a === 'down') { apply(() => { const j = a === 'up' ? i - 1 : i + 1; [doc.layouts[i], doc.layouts[j]] = [doc.layouts[j], doc.layouts[i]]; }); if (space.mode !== 'model') setSpace({ mode: 'model' }); return; }
      if (a === 'del') { if (space.mode !== 'model') setSpace({ mode: 'model' }); apply(() => { doc.layouts.splice(i, 1); }); return; }
      if (a === 'new') { apply(() => { newSheet(); }); return; }
      if (a === 'renum') { apply(() => { doc.layouts.forEach((L, k) => { L.sheetNo = `${ss.prefix || ''}${String(k + 1).padStart(2, '0')}`; L.name = `${L.sheetNo} ${sheetTitle(L)}`; }); }); return; }
      if (a === 'list') {
        apply(); wrap.remove();
        if (space.mode === 'model') setSpace({ mode: 'paper', li: 0 });
        const L = curLayout(), [pw, ph] = paperSize(L);
        recordChange(() => { L.ents.push({ ...sheetListTable(P(pw - 165 / sheetMM(L), ph - 15 / sheetMM(L))), id: doc.nextId++, layer: doc.currentLayer }); });
        log('Sheet list table inserted (top right of this sheet).'); return;
      }
      if (a === 'publish') { apply(); wrap.remove(); publish(); }
    });
    paint();
    document.body.appendChild(wrap);
  }
  function publish() {
    const pages = doc.layouts.map((L) => { if (!L.init) initLayout(L); return { items: layoutItems(L), geom: layoutGeom(L, S.plot) }; })
      .filter((p) => p.items.length);
    if (!pages.length) { log('No layouts to publish.', 'err'); return; }
    const n = `${fileName}-sheets.pdf`; IO.deliver(n, IO.toPDFPages(pages, fileName), 'application/pdf', () => log(`Published ${pages.length} sheet(s) to ${n}.`));
  }

  /* ================================ Text & dimension styles ================================ */
  function styleOptions(obj, cur) { return Object.keys(obj).map((n) => `<option ${n === cur ? 'selected' : ''}>${esc(n)}</option>`).join(''); }
  function refreshStyleControls() {
    const ts = $('#rbTextStyle'), ds = $('#rbDimStyle');
    if (ts) ts.innerHTML = styleOptions(doc.textStyles, S.textStyle);
    if (ds) ds.innerHTML = styleOptions(doc.dimStyles, S.dimStyle);
  }
  document.addEventListener('change', (ev) => {
    if (ev.target.id === 'rbTextStyle') { S.textStyle = ev.target.value; autosave(); }
    if (ev.target.id === 'rbDimStyle') { S.dimStyle = ev.target.value; autosave(); }
    if (ev.target.id === 'rbNamedView') { const v = ev.target.value; if (v) startCommand('VIEW:' + v); }
  });
  let tsSel = 'Standard';
  /* ---- fonts: the built-in list plus every font installed on this computer ---- */
  const FONT_CANDIDATES = ['Calibri', 'Cambria', 'Candara', 'Consolas', 'Constantia', 'Corbel', 'Segoe UI', 'Segoe Print', 'Segoe Script', 'Trebuchet MS', 'Palatino Linotype', 'Book Antiqua', 'Century Gothic', 'Century', 'Century Schoolbook', 'Garamond', 'Bookman Old Style', 'Comic Sans MS', 'Impact', 'Lucida Console', 'Lucida Sans Unicode', 'Lucida Sans', 'Lucida Handwriting', 'Franklin Gothic Medium', 'Gill Sans MT', 'Rockwell', 'Tw Cen MT', 'Verdana Pro', 'Bahnschrift', 'Sylfaen', 'Gabriola', 'Ebrima', 'Nirmala UI', 'Gautami', 'Mangal', 'Latha', 'Kartika', 'Raavi', 'Tunga', 'Vani', 'Shruti', 'Mv Boli', 'Microsoft Sans Serif', 'MS Gothic', 'MS Mincho', 'Meiryo', 'Yu Gothic', 'SimSun', 'SimHei', 'Microsoft YaHei', 'Microsoft JhengHei', 'Malgun Gothic', 'Arial Black', 'Arial Rounded MT Bold', 'Calisto MT', 'Cooper Black', 'Copperplate Gothic', 'Courier', 'Georgia Pro', 'Haettenschweiler', 'Harrington', 'Informal Roman', 'Jokerman', 'Lucida Bright', 'Maiandra GD', 'Monotype Corsiva', 'OCR A Extended', 'Papyrus', 'Perpetua', 'Playbill', 'Rage Italic', 'Segoe UI Light', 'Segoe UI Semibold', 'Segoe UI Symbol', 'Stencil', 'Symbol', 'Wingdings', 'Webdings', 'Helvetica', 'Helvetica Neue', 'Avenir', 'Avenir Next', 'Futura', 'Optima', 'Baskerville', 'Didot', 'Hoefler Text', 'American Typewriter', 'Menlo', 'Monaco', 'Andale Mono', 'Geneva', 'Gill Sans', 'Skia', 'San Francisco', 'SF Pro Text', 'Roboto', 'Roboto Condensed', 'Roboto Mono', 'Open Sans', 'Noto Sans', 'Noto Serif', 'Noto Sans Telugu', 'Noto Sans Devanagari', 'Noto Mono', 'Lato', 'Montserrat', 'Source Sans Pro', 'Source Code Pro', 'Ubuntu', 'Ubuntu Mono', 'Cantarell', 'DejaVu Sans', 'DejaVu Serif', 'DejaVu Sans Mono', 'Liberation Sans', 'Liberation Serif', 'Liberation Mono', 'Liberation Sans Narrow', 'FreeSans', 'FreeSerif', 'FreeMono', 'Droid Sans', 'Droid Serif', 'Fira Sans', 'Fira Code', 'Inter', 'Poppins', 'Raleway', 'Merriweather', 'PT Sans', 'PT Serif', 'Cascadia Code', 'Cascadia Mono', 'Gadugi', 'Leelawadee UI', 'Myanmar Text', 'Javanese Text', 'Aptos', 'Aptos Display', 'Aptos Narrow', 'Bahnschrift Condensed', 'Sitka Text', 'Marlett'];
  const fontInstalled = (() => {
    let cx = null;
    return (name) => {
      try {
        cx = cx || document.createElement('canvas').getContext('2d');
        const t = 'mmmmmmmmmmlliWÖ0123@';
        return ['monospace', 'serif', 'sans-serif'].some((b) => { cx.font = `72px ${b}`; const w0 = cx.measureText(t).width; cx.font = `72px "${name}", ${b}`; return cx.measureText(t).width !== w0; });
      } catch (e) { return false; }
    };
  })();
  const fontChecked = new Set();
  function probeFonts() {
    const names = new Set(FONT_CANDIDATES);
    for (const st of Object.values(doc.textStyles || {})) if (st && st.font) names.add(st.font);
    const fresh = [...names].filter((n) => !fontChecked.has(n)); fresh.forEach((n) => fontChecked.add(n));
    if (Ent.addFonts(fresh.filter((n) => !FONTS[n] && fontInstalled(n)))) { styleVersion++; }
  }
  function fillFontList(cur) {
    probeFonts();
    const names = Ent.fontNames();
    if (cur && !names.includes(cur)) names.push(cur);
    $('#tsFont').innerHTML = names.map((f) => `<option ${f === cur ? 'selected' : ''} style="font-family:${esc(Ent.fontCss(f))}">${esc(f)}</option>`).join('');
    const c = $('#tsFontCount'); if (c) c.textContent = names.length + ' fonts';
  }
  async function loadAllSystemFonts() {
    if (typeof window.queryLocalFonts !== 'function') { log('This browser cannot list all fonts; the common installed fonts are shown. The desktop app can list them all.', 'muted'); return; }
    try {
      const all = await window.queryLocalFonts();
      const n = Ent.addFonts([...new Set(all.map((f) => f.family))]);
      styleVersion++; render();
      fillFontList(doc.textStyles[tsSel] && doc.textStyles[tsSel].font);
      log(`${n} more installed fonts added to the list.`);
    } catch (e) { log('Fonts were not listed: permission was not given.', 'err'); }
  }
  const renderTsPreview = (st, w) => {
    const pv = $('#tsPreview');
    if (!pv) return;
    const f = typeof st === 'string' ? st : (st && st.font) || 'Arial';
    const shx = Ent.shxOf ? Ent.shxOf(null, typeof st === 'string' ? { font: f } : st) : (typeof SHXFonts !== 'undefined' ? SHXFonts.match(f, st && st.fontFile) : null);
    if (shx && typeof SHXFonts !== 'undefined') {
      const lay = SHXFonts.layout('AaBbCc 123 Ø25', 16, shx, { wf: w || 1, x: 0, y: 0, italic: !!st.italic });
      const d = lay.polylines.map((pl) => 'M' + pl.map((p) => `${(p.x + 6).toFixed(1)} ${(22 - p.y).toFixed(1)}`).join('L')).join(' ');
      const vw = Math.max(140, Math.ceil(lay.width + 12));
      pv.style.fontFamily = '';
      pv.style.transform = '';
      pv.innerHTML = `<svg width="100%" height="30" viewBox="0 0 ${vw} 30" preserveAspectRatio="xMidYMid meet" style="display:block"><path d="${d}" fill="none" stroke="currentColor" stroke-width="${Math.max(0.8, 16 * (st.bold ? 0.095 : lay.strokeRatio)).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    } else {
      pv.textContent = 'AaBbCc 123 Ø25';
      pv.style.fontFamily = Ent.fontCss(f); pv.style.fontWeight = st && st.bold ? 'bold' : 'normal'; pv.style.fontStyle = st && st.italic ? 'italic' : 'normal';
      pv.style.transform = `scaleX(${w || 1})`;
    }
  };
  function openTextStyleDlg() {
    if (!doc.textStyles[tsSel]) tsSel = S.textStyle in doc.textStyles ? S.textStyle : 'Standard';
    const d = $('#dlgTextStyle');
    const st = doc.textStyles[tsSel];
    $('#tsList').innerHTML = Object.keys(doc.textStyles).map((n) => `<div class="sitem ${n === tsSel ? 'on' : ''}" data-n="${esc(n)}">${n === S.textStyle ? '▶ ' : ''}${esc(n)}</div>`).join('');
    fillFontList(st.font);
    $('#tsHeight').value = st.height || 0; $('#tsWidth').value = st.width || 1; $('#tsBold').checked = !!st.bold; $('#tsItalic').checked = !!st.italic;
    renderTsPreview(st, st.width || 1);
    togglePalette('#dlgTextStyle', true);
  }
  $('#tsAllFonts').onclick = loadAllSystemFonts;
  setTimeout(() => { try { probeFonts(); render(); } catch (e) { /* fonts are optional */ } }, 1200);
  $('#tsList').addEventListener('click', (ev) => { const it = ev.target.closest('.sitem'); if (it) { tsSel = it.dataset.n; openTextStyleDlg(); } });
  const tsPreviewUpdate = () => {
    const f = $('#tsFont').value, w = Math.max(0.1, +$('#tsWidth').value || 1), h = Math.max(0, +$('#tsHeight').value || 0);
    const prev = doc.textStyles[tsSel] || {};
    const ns = { ...prev, font: f, height: h, width: w };
    for (const [k, id] of [['bold', '#tsBold'], ['italic', '#tsItalic']]) if ($(id).checked) ns[k] = true; else delete ns[k];
    if (f !== prev.font) delete ns.fontFile;   // a different font writes its own font file, not the imported one
    doc.textStyles = { ...doc.textStyles, [tsSel]: ns };
    styleVersion++;
    renderTsPreview(ns, w);
    render();
  };
  const tsApply = () => recordChange(tsPreviewUpdate);
  ['#tsFont', '#tsHeight', '#tsWidth', '#tsBold', '#tsItalic'].forEach((id) => {
    $(id).addEventListener('input', tsPreviewUpdate);
    $(id).addEventListener('change', () => { tsApply(); openTextStyleDlg(); });
  });
  $('#tsNew').onclick = async () => { const n = await askText('New text style name:', 'Style' + Object.keys(doc.textStyles).length); if (!n || doc.textStyles[n]) return; recordChange(() => { doc.textStyles = { ...doc.textStyles, [n]: { ...doc.textStyles[tsSel] } }; }); tsSel = n; openTextStyleDlg(); refreshStyleControls(); };
  $('#tsDel').onclick = () => { if (tsSel === 'Standard') { log('Standard cannot be deleted.', 'err'); return; } const used = [...doc.entities, ...doc.layouts.flatMap((L) => L.ents)].some((e) => e.style === tsSel); if (used) { log('Style is in use.', 'err'); return; } recordChange(() => { const t = { ...doc.textStyles }; delete t[tsSel]; doc.textStyles = t; }); if (S.textStyle === tsSel) S.textStyle = 'Standard'; tsSel = 'Standard'; openTextStyleDlg(); refreshStyleControls(); };
  $('#tsCur').onclick = () => { S.textStyle = tsSel; autosave(); openTextStyleDlg(); refreshStyleControls(); };
  $('#tsClose').onclick = () => { $('#dlgTextStyle').hidden = true; refreshStyleControls(); };

  let dsSel = 'Standard';
  /* the style a dimension follows (no name, no own height: Standard) */
  const dimStyleName = (e) => (e.dimstyle && doc.dimStyles[e.dimstyle] ? e.dimstyle : (e.dimstyle || e.h == null ? 'Standard' : null));
  const DIM_OVR = [['h', 'text height'], ['scale', 'overall scale'], ['asz', 'arrow size'], ['arrow', 'arrowheads'], ['exo', 'extension offset'], ['exe', 'extension beyond'],
    ['dec', 'decimal places'], ['lfac', 'measurement scale'], ['prefix', 'prefix'], ['suffix', 'suffix'], ['tad', 'text placement'], ['tstyle', 'text style'],
    ['tolMode', 'tolerance type'], ['tolUpper', 'tolerance upper'], ['tolLower', 'tolerance lower'], ['tolFac', 'tolerance height'], ['tolDec', 'tolerance decimals'], ['tolJust', 'tolerance position']];
  const allDims = () => [...doc.entities, ...doc.layouts.flatMap((L) => L.ents)].filter((e) => e.type === 'dim');
  function dimStyleInfo() {
    const box = $('#dsInfo'); if (!box) return;
    const users = allDims().filter((e) => dimStyleName(e) === dsSel);
    const withOvr = users.filter((e) => DIM_OVR.some(([k]) => e[k] != null));
    const keys = DIM_OVR.filter(([k]) => withOvr.some((e) => e[k] != null)).map(([, l]) => l);
    let h = `<div><b>${esc(dsSel)}</b>${dsSel === S.dimStyle ? ' (current: new dimensions use it)' : ''}</div>`;
    h += `<div>Used by <b>${users.length}</b> dimension${users.length === 1 ? '' : 's'} in this drawing.</div>`;
    const other = allDims().length - users.length;
    if (!users.length && other) h += `<div class="ds-warn">No dimension uses this style, so changing it changes nothing in the drawing. Pick the style marked ▶ or the one your dimensions use.</div>`;
    if (withOvr.length) {
      h += `<div class="ds-warn"><b>${withOvr.length}</b> of them have their own settings (from Properties or Match Properties) that win over the style: ${esc(keys.join(', '))}.`
        + '<button class="btn" id="dsClearOvr" title="Remove the own settings of these dimensions, so they follow the style again">Make them follow the style</button></div>';
    }
    box.innerHTML = h;
    const b = $('#dsClearOvr');
    if (b) b.onclick = () => {
      recordChange(() => { for (const e of withOvr) for (const [k] of DIM_OVR) delete e[k]; });
      styleVersion++; render(); dimStyleInfo();
      log(`${withOvr.length} dimension(s) now follow the "${dsSel}" style.`);
    };
  }
  let dsTab = 0;
  function openDimStyleDlg(fresh) {
    if (fresh) {   // open on the style of the selected dimensions, else on the current style
      const sel = [...selection].map(byId).filter((e) => e && e.type === 'dim').map(dimStyleName).filter(Boolean);
      dsSel = sel.length ? sel[0] : S.dimStyle;
    }
    if (!doc.dimStyles[dsSel]) dsSel = S.dimStyle in doc.dimStyles ? S.dimStyle : 'Standard';
    const st = { ...doc.dimStyles[dsSel], ...Ent.dimExtra(doc.dimStyles[dsSel]) };   // settings an older drawing lacks show their defaults
    $('#dsPreviewCap').textContent = 'Preview of: ' + dsSel;
    $('#dsList').innerHTML = Object.keys(doc.dimStyles).map((n) => `<div class="sitem ${n === dsSel ? 'on' : ''}" data-n="${esc(n)}">${n === S.dimStyle ? '▶ ' : ''}${esc(n)}</div>`).join('');
    const sel = (k, opts, cur) => `<select data-k="${k}">${opts.map((o) => { const [v, l] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}" ${String(cur == null ? '' : cur) === String(v) ? 'selected' : ''}>${esc(l)}</option>`; }).join('')}</select>`;
    const ARR = ['closed', 'open', 'oblique', 'dot', 'none'];
    const fld = (f) => {
      const [k, l, t, o] = f, v = st[k];
      if (t === 'chk') return `<label class="dsck"><input data-k="${k}" data-t="chk" type="checkbox" ${v ? 'checked' : ''}> ${l}</label>`;
      if (t === 'clr') return `<label>${l} <span class="dsclr"><input data-k="${k}" data-t="clr" type="color" value="${/^#[0-9a-f]{6}$/i.test(v || '') ? v : '#ffffff'}"><button class="btn" data-clr="${k}" title="Use the object's own colour">By object</button></span></label>`;
      if (t === 'sel') return `<label>${l} ${sel(k, o, v)}</label>`;
      if (t === 's') return `<label>${l} <input data-k="${k}" data-t="s" type="text" value="${esc(v == null ? '' : v)}"></label>`;
      return `<label>${l} <input data-k="${k}" data-t="n" type="number" step="any" value="${esc(v == null ? '' : v)}"></label>`;
    };
    const TABS = [
      ['Lines', [['clrD', 'Dimension line colour', 'clr'], ['clrE', 'Extension line colour', 'clr'], ['exe', 'Extension beyond dimension line'], ['exo', 'Offset from origin point'], ['bsp', 'Baseline spacing (0 = automatic)'], ['sd1', 'Hide dimension line, first half', 'chk'], ['sd2', 'Hide dimension line, second half', 'chk'], ['se1', 'Hide extension line 1', 'chk'], ['se2', 'Hide extension line 2', 'chk']]],
      ['Symbols and Arrows', [['arrow', 'First arrowhead', 'sel', ARR], ['arrow2', 'Second arrowhead', 'sel', [['', '(same as first)'], ...ARR]], ['asz', 'Arrow size'], ['cen', 'Centre mark size (+ mark, - lines, 0 none)'], ['arcSym', 'Arc length symbol', 'sel', [['above', 'Above the text'], ['preceding', 'Before the text'], ['none', 'None']]]]],
      ['Text', [['tstyle', 'Text style', 'tsty'], ['clrT', 'Text colour', 'clr'], ['txt', 'Text height'], ['tad', 'Vertical position', 'sel', [['above', 'Above the line'], ['centered', 'Centred (line broken)'], ['below', 'Below the line']]], ['gap', 'Distance from dimension line (blank = automatic)'], ['talign', 'Text direction', 'sel', [['aligned', 'Along the dimension line'], ['horizontal', 'Always horizontal'], ['iso', 'Along the line (ISO style)']]], ['frame', 'Draw a frame around the text', 'chk']]],
      ['Fit', [['scale', 'Overall scale (all sizes above)'], ['anno', 'Follow the annotation scale', 'chk'], ['tmove', 'Text moved away by hand', 'sel', [['', 'Joined by a leader line'], ['free', 'Without a leader line']]]]],
      ['Primary Units', [['ufmt', 'Unit format', 'sel', [['decimal', 'Decimal'], ['scientific', 'Scientific'], ['fractional', 'Fractional'], ['engineering', 'Engineering (ft-in)'], ['architectural', 'Architectural (ft-in, fractions)']]], ['dec', 'Precision (decimals, or fraction 1/2^n)'], ['dsep', 'Decimal separator', 'sel', [['.', 'Period (.)'], [',', 'Comma (,)'], [' ', 'Space']]], ['rnd', 'Round off to (0 = none)'], ['prefix', 'Prefix', 's'], ['suffix', 'Suffix', 's'], ['lfac', 'Measurement scale factor'], ['zsup', 'Zero suppression', 'sel', [['', 'None'], ['lead', 'Leading zeros'], ['trail', 'Trailing zeros'], ['both', 'Both']]], ['afmt', 'Angle format', 'sel', [['deg', 'Decimal degrees'], ['dms', 'Degrees, minutes, seconds'], ['grad', 'Gradians'], ['rad', 'Radians']]], ['adec', 'Angle precision (blank = same)']]],
      ['Alternate Units', [['alt', 'Show alternate units [in brackets]', 'chk'], ['altf', 'Multiplier (0.03937 = mm to inch)'], ['altd', 'Precision'], ['altPre', 'Prefix', 's'], ['altSuf', 'Suffix', 's']]],
      ['Tolerances', [['tolMode', 'Method', 'sel', [['', 'None'], ['symmetric', 'Symmetric (+/-)'], ['deviation', 'Deviation (+upper/-lower)'], ['limits', 'Limits (max/min)'], ['basic', 'Basic (parenthesised)']]], ['tolJust', 'Position beside the value', 'sel', [['top', 'Top'], ['middle', 'Middle'], ['bottom', 'Bottom']]], ['tolUpper', 'Upper value'], ['tolLower', 'Lower value'], ['tolFac', 'Height factor'], ['tolDec', 'Precision (blank = same)'], ['tolZsup', 'Zero suppression of the tolerance values', 'sel', [['', 'None'], ['lead', 'Leading zeros'], ['trail', 'Trailing zeros'], ['both', 'Both']]]]],
    ];
    const tabNow = dsTab < TABS.length ? dsTab : 0;
    $('#dsFields').innerHTML = `<div class="dstabs">${TABS.map((t, i) => `<button class="dstab ${i === tabNow ? 'on' : ''}" data-tab="${i}">${t[0]}</button>`).join('')}</div>`
      + TABS.map((t, i) => `<div class="dspane" data-pane="${i}" ${i === tabNow ? '' : 'hidden'}>${t[1].map((f) => (f[2] === 'tsty' ? `<label>${f[1]} <select data-k="tstyle">${styleOptions(doc.textStyles, st.tstyle)}</select></label>` : fld(f))).join('')}</div>`).join('');
    $$('#dsFields .dstab').forEach((b) => { b.onclick = () => { dsTab = +b.dataset.tab; $$('#dsFields .dstab').forEach((x) => x.classList.toggle('on', x === b)); $$('#dsFields .dspane').forEach((p) => { p.hidden = +p.dataset.pane !== dsTab; }); }; });
    $$('#dsFields [data-clr]').forEach((b) => { b.onclick = () => recordChange(() => { doc.dimStyles = { ...doc.dimStyles, [dsSel]: { ...doc.dimStyles[dsSel], [b.dataset.clr]: '' } }; styleVersion++; render(); drawDimPreview(); }); });
    $$('#dsFields [data-k]').forEach((el) => {
      const applyDimField = () => {
        const ns = { ...doc.dimStyles[dsSel] };
        const k = el.dataset.k, t = el.dataset.t;
        if (t === 'chk') ns[k] = el.checked;
        else if (t === 'clr' || t === 's' || el.tagName === 'SELECT') ns[k] = el.value;
        else {
          const raw = el.value.trim();
          if (raw === '' && (k === 'gap' || k === 'adec' || k === 'tolDec')) ns[k] = null;
          else ns[k] = k === 'cen' ? (+raw || 0) : (k === 'dec' || k === 'adec' || k === 'altd') ? Math.max(0, Math.min(8, Math.round(+raw || 0))) : Math.max(0, +raw || 0);
        }
        doc.dimStyles = { ...doc.dimStyles, [dsSel]: ns };
        styleVersion++;
        drawDimPreview();
      };
      if (el.tagName !== 'SELECT' && el.type !== 'checkbox') el.addEventListener('input', () => { applyDimField(); render(); });
      el.addEventListener('change', () => recordChange(() => { applyDimField(); render(); }));
    });
    togglePalette('#dlgDimStyle', true);
    drawDimPreview();
    dimStyleInfo();
  }
  function drawDimPreview() {
    const cv = $('#dsPreview'), g = cv.getContext('2d'), dpr = devicePixelRatio || 1;
    cv.width = 220 * dpr; cv.height = 150 * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#1d232b'; g.fillRect(0, 0, 220, 150);
    const dims = [{ type: 'dim', dimstyle: dsSel, x1: 0, y1: 0, x2: 60, y2: 0, ox: 30, oy: -14, rot: 0 }, { type: 'dim', dimstyle: dsSel, x1: 0, y1: 0, x2: 0, y2: 30, ox: -16, oy: 15, rot: Math.PI / 2 },
      { type: 'dim', kind: 'rad', dimstyle: dsSel, x1: 85, y1: 22, r: 14, ox: 110, oy: 42 }, { type: 'dim', kind: 'ang', dimstyle: dsSel, vx: 60, vy: 0, x1: 85, y1: 0, x2: 78, y2: 14, ox: 82, oy: 6 }];
    const T = (p) => [32 + p.x * 1.55, 108 - p.y * 1.55];
    g.strokeStyle = '#8a94a3'; g.beginPath(); g.moveTo(...T(P(0, 0))); g.lineTo(...T(P(60, 0))); g.lineTo(...T(P(60, 30))); g.lineTo(...T(P(0, 30))); g.closePath(); g.moveTo(...T(P(60, 0))); g.lineTo(...T(P(85, 0))); g.moveTo(...T(P(60, 0))); g.lineTo(...T(P(78, 14))); g.stroke();
    g.beginPath(); g.arc(...T(P(85, 22)), 14 * 1.55, 0, G.TAU); g.stroke();
    const own = '#4fd16b';
    for (const d of dims) for (const pr of Ent.prims(d)) {
      g.strokeStyle = g.fillStyle = pr.color || own;
      if (pr.k === 'seg') { g.beginPath(); g.moveTo(...T(pr.a)); g.lineTo(...T(pr.b)); g.stroke(); }
      else if (pr.k === 'arc') { g.beginPath(); g.arc(...T(pr.c), pr.r * 1.55, -pr.a1, -pr.a1 - G.arcSpan(pr.a1, pr.a2), true); g.stroke(); }
      else if (pr.k === 'tri' || pr.k === 'fill') { const pts = pr.k === 'tri' ? pr.pts : pr.loops[0]; g.beginPath(); pts.forEach((q, i) => (i ? g.lineTo(...T(q)) : g.moveTo(...T(q)))); g.fill(); }
      else if (pr.k === 'text') {
        if (pr.shx && typeof SHXFonts !== 'undefined' && SHXFonts.canDraw(pr.s)) {
          const lay = SHXFonts.layout(pr.s, pr.h, pr.shx, { wf: pr.wf || 1, align: pr.align || 'left', rot: pr.rot || 0, x: pr.p.x, y: pr.p.y, italic: !!pr.italic });
          g.save(); g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = Math.max(0.65, pr.h * 1.55 * lay.strokeRatio);
          g.beginPath();
          for (const pl of lay.polylines) pl.forEach((pt, i) => (i ? g.lineTo(...T(pt)) : g.moveTo(...T(pt))));
          g.stroke(); g.restore();
        } else { g.save(); g.translate(...T(pr.p)); g.rotate(-pr.rot); g.font = `${pr.h * 1.55}px ${Ent.fontCss(pr.font)}`; g.textAlign = pr.align; g.fillText(pr.s, 0, 0); g.restore(); }
      }
    }
  }
  $('#dsList').addEventListener('click', (ev) => { const it = ev.target.closest('.sitem'); if (it) { dsSel = it.dataset.n; openDimStyleDlg(); } });
  $('#dsNew').onclick = async () => { const n = await askText('New dimension style name (copy of the selected style):', 'Copy of ' + dsSel); if (!n || doc.dimStyles[n]) return; recordChange(() => { doc.dimStyles = { ...doc.dimStyles, [n]: { ...doc.dimStyles[dsSel] } }; }); dsSel = n; openDimStyleDlg(); refreshStyleControls(); };
  $('#dsMod').onclick = () => { const inp = $('#dsFields .dspane:not([hidden]) input, #dsFields .dspane:not([hidden]) select'); if (inp) inp.focus(); log(`Modifying dimension style "${dsSel}".`, 'muted'); };
  $('#dsOvr').onclick = async () => {
    const selDims = [...selection].map(byId).filter((e) => e && e.type === 'dim');
    const curScale = doc.dimStyles[dsSel] && doc.dimStyles[dsSel].scale != null ? doc.dimStyles[dsSel].scale : 1;
    const v = await askText(`Override overall scale for ${selDims.length ? selDims.length + ' selected dimension(s)' : 'style "' + dsSel + '"'} (blank to cancel):`, String(curScale));
    if (v == null || !String(v).trim()) return;
    const num = parseFloat(v);
    if (!isFinite(num) || num <= 0) { log('Invalid scale value.', 'err'); return; }
    recordChange(() => {
      if (selDims.length) { for (const e of selDims) replaceEntity(e.id, { ...Ent.clone(e), scale: num }); }
      else { doc.dimStyles = { ...doc.dimStyles, [dsSel]: { ...doc.dimStyles[dsSel], scale: num } }; }
      styleVersion++;
    });
    drawDimPreview(); dimStyleInfo(); render();
    log(selDims.length ? `Applied scale override (${num}) to ${selDims.length} dimension(s).` : `Updated "${dsSel}" overall scale to ${num}.`);
  };
  $('#dsCmp').onclick = () => {
    const others = Object.keys(doc.dimStyles).filter((n) => n !== dsSel);
    if (!others.length) { log('Only one dimension style exists to compare.', 'muted'); return; }
    const other = others.includes('Standard') ? 'Standard' : others[0];
    const a = { ...Ent.dimExtra(doc.dimStyles[dsSel]), ...doc.dimStyles[dsSel] };
    const b = { ...Ent.dimExtra(doc.dimStyles[other]), ...doc.dimStyles[other] };
    const diffs = [];
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (k.startsWith('_')) continue;
      if (String(a[k] ?? '') !== String(b[k] ?? '')) diffs.push(`${k}: ${a[k] ?? '(default)'} vs ${b[k] ?? '(default)'}`);
    }
    const box = $('#dsInfo');
    if (box) box.innerHTML = `<div><b>Compare "${esc(dsSel)}" vs "${esc(other)}"</b></div>`
      + (diffs.length ? `<div class="small muted">${diffs.slice(0, 12).map(esc).join('<br>')}</div>` : '<div class="small muted">No differences.</div>');
  };
  $('#dsDel').onclick = () => { if (dsSel === 'Standard') { log('Standard cannot be deleted.', 'err'); return; } if ([...doc.entities, ...doc.layouts.flatMap((L) => L.ents)].some((e) => e.dimstyle === dsSel)) { log('Style is in use.', 'err'); return; } recordChange(() => { const t = { ...doc.dimStyles }; delete t[dsSel]; doc.dimStyles = t; }); if (S.dimStyle === dsSel) S.dimStyle = 'Standard'; dsSel = 'Standard'; openDimStyleDlg(); refreshStyleControls(); };
  $('#dsCur').onclick = () => { S.dimStyle = dsSel; autosave(); openDimStyleDlg(); refreshStyleControls(); };
  $('#dsClose').onclick = () => { $('#dlgDimStyle').hidden = true; refreshStyleControls(); };

  /* ================================ Attribute editor ================================ */
  function editAttributes(id) {
    const e = byId(id);
    const def = e && doc.blocks[e.name];
    const atts = def ? def.ents.filter((k) => k.type === 'attdef') : [];
    if (!atts.length) { log('This block has no attributes.', 'muted'); return false; }
    $('#attTitle').textContent = `Block: ${e.name}`;
    $('#attRows').innerHTML = atts.map((a) => `<label><span>${esc(a.prompt || a.tag)}<small>${esc(a.tag)}</small></span><input data-tag="${esc(a.tag)}" value="${esc(e.attribs && e.attribs[a.tag] != null ? e.attribs[a.tag] : (a.def || ''))}"></label>`).join('');
    $('#attOk').onclick = () => {
      const vals = {};
      $$('#attRows input').forEach((inp) => { vals[inp.dataset.tag] = inp.value; });
      recordChange(() => { const t = Ent.clone(byId(id)); t.attribs = vals; replaceEntity(id, t); });
      $('#dlgAttr').hidden = true; cmdInput.focus();
    };
    const bedit = def && !def.xref && (!e.name.startsWith('*') || isUserAnon(e.name));
    $('#attBedit').hidden = !bedit;
    $('#attBedit').onclick = () => { $('#dlgAttr').hidden = true; editBlock(e.name); };
    togglePalette('#dlgAttr', true);
    setTimeout(() => { const f = $('#attRows input'); if (f) f.focus(); }, 0);
    return true;
  }
  $('#attCancel').onclick = () => { $('#dlgAttr').hidden = true; cmdInput.focus(); };

  /* ================================ Quick Select ================================ */
  function openQSelect() {
    const types = [...new Set(ents().map((e) => e.type))];
    $('#qsType').innerHTML = '<option value="*">Multiple (all types)</option>' + types.map((t) => `<option value="${t}">${TYPE_NAMES[t] || t}</option>`).join('');
    updateQsValues();
    togglePalette('#dlgQS', true);
  }
  function updateQsValues() {
    const prop = $('#qsProp').value;
    let vals;
    if (prop === 'layer') vals = doc.layers.map((l) => [l.name, l.name]);
    else if (prop === 'color') vals = [['', 'ByLayer'], ...Object.keys(ACI_NAMES).map((k) => [k, ACI_NAMES[k]])];
    else if (prop === 'lt') vals = [['', 'ByLayer'], ...Object.keys(LINETYPES).map((k) => [k, ltName(k)])];
    else if (prop === 'name') vals = Object.keys(doc.blocks).map((n) => [n, n]);
    else vals = [['', 'ByLayer'], ...LINEWEIGHTS.map((w) => [String(w), w.toFixed(2) + ' mm'])];
    $('#qsValue').innerHTML = vals.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('');
  }
  $('#qsProp').onchange = updateQsValues;
  $('#qsOk').onclick = () => {
    const type = $('#qsType').value, prop = $('#qsProp').value, op = $('#qsOp').value, val = $('#qsValue').value;
    const match = (e) => {
      if (type !== '*' && e.type !== type) return false;
      let v = e[prop];
      v = v == null ? '' : String(v);
      return op === '=' ? v === val : v !== val;
    };
    const pool = $('#qsWithin').checked && selection.size ? [...selection].map(byId).filter(Boolean) : ents().filter(isEditable);
    selection.clear();
    pool.filter(match).forEach((e) => selection.add(e.id));
    log(`${selection.size} object(s) selected.`);
    $('#dlgQS').hidden = true; refreshSelectionUI(); render(); cmdInput.focus();
  };
  $('#qsCancel').onclick = () => { $('#dlgQS').hidden = true; };

  /* Last-resort reporting for errors thrown outside a command's own try/catch, so a render or
     async failure is visible in the command history instead of only in the browser console. */
  let lastErrorText = '', lastErrorAt = 0;
  function reportUnexpected(err) {
    const text = (err && err.message) || String(err || 'Unknown error');
    const now = Date.now();
    if (text === lastErrorText && now - lastErrorAt < 3000) return;
    lastErrorText = text; lastErrorAt = now;
    console.error(err);
    try { log('Unexpected error: ' + text, 'err'); } catch (e) { /* history unavailable */ }
  }
  window.addEventListener('error', (ev) => reportUnexpected(ev.error || ev.message));
  window.addEventListener('unhandledrejection', (ev) => { ev.preventDefault(); reportUnexpected(ev.reason); });

  /* ================================ Boot ================================ */
  // Licence gate: a 14-day trial, then a licence key is required (see js/licence.js).
  // The gate is awaited before the workspace becomes usable, and the licence is re-checked
  // continuously while running so deleting/expiting a key mid-session re-locks the app.
  /* Desktop: the Rust backend is authoritative. The boot gate asks Rust first and only
     falls back to the JS verifier when there is no Tauri bridge (browser build). The gate
     is awaited, and licence.js re-checks continuously, so deleting/expiting a key
     mid-session re-locks the app. */
  async function rustStatus() {
    if (!window.WebCADLicence || !window.WebCADLicence.rustStatus) return null;
    try { return await window.WebCADLicence.rustStatus(); } catch (e) { return null; }
  }
  function bootLicence() {
    if (!window.WebCADLicence) {
      // licence.js missing or broken: fail closed instead of running unlicensed.
      log('The licence module is missing or damaged. Reinstall Cadora.', 'err');
      try {
        const g = document.getElementById('licenceGate');
        if (g) {
          g.hidden = false; g.style.display = 'grid';
          const m = g.querySelector('[data-lic-msg]');
          if (m) m.textContent = 'The licence module is missing or damaged. Reinstall Cadora.';
        }
        for (const el of Array.from(document.body.children)) if (el !== g && el.tagName !== 'SCRIPT') el.inert = true;
      } catch (e) { /* no DOM */ }
      return Promise.resolve(null);
    }
    const lic = window.WebCADLicence;
    const watch = () => lic.watchLicence((blocked, first) => {
      if (first) log(`Licence check failed (${blocked.mode}${blocked.reason ? ': ' + blocked.reason : ''}).`, 'err');
      lic.showGate();
    });
    const blockedMode = (st) => !st || st.mode === 'expired' || st.mode === 'invalid';
    const report = (st) => {
      if (st.mode === 'licensed') log(`Licence: activated (${st.name ? st.name + ' · ' : ''}${st.serial})`, 'muted');
      else if (st.mode === 'trial') log(`Cadora trial: ${st.daysLeft} day(s) remaining (expires ${st.expiresOn}).`, 'muted');
    };
    // Watch from the start, so a gate hidden by hand during boot comes straight back too.
    watch();
    return (async () => {
      try {
        // Desktop: Rust decides. The gate stays up until the copy is usable again.
        let rs = await rustStatus();
        if (rs) {
          while (blockedMode(rs)) { await lic.showGate(); rs = await rustStatus(); }
          report(rs);
          return rs;
        }
        // Browser: show the gate at once from the quick check, then confirm with the full
        // (signature) check — a stored key that is well formed but forged is caught here.
        if (lic.needsGate()) lic.showGate();
        let s = await lic.status();
        if (s.mode === 'invalid') log(`Saved licence could not be verified (${s.reason}). Paste a valid licence key.`, 'err');
        while (blockedMode(s)) { await lic.showGate(); s = await lic.status(); }
        report(s);
        return s;
      } catch (e) {
        // Fail closed: an unexpected error keeps the gate up rather than unlocking the app.
        log('Licence check failed: ' + (e && e.message ? e.message : e), 'err');
        try { lic.showGate(); } catch (e2) { /* ignore */ }
        return null;
      }
    })();
  }
  bootLicence();
  try {
    const s = JSON.parse(localStorage.getItem(STORE_SET) || 'null');
    if (s) { delete s.ltScale; Object.assign(S, s); S.osnapModes = { ...DEFAULT_OSNAP, ...(s.osnapModes || {}) }; }
  } catch (e) { /* ignore */ }
  if (S.ribbonState && RIBBON_STATES.includes(S.ribbonState)) setRibbonState(S.ribbonState);
  S.autoDim = false;   // always start in regular mode; enabled only when the user clicks AD
  applyUiTheme();
  if (menuBarEl) menuBarEl.hidden = S.menuBar === false;
  Ent.precision = S.precision;
  let restored = false;
  if (window.WebCADDesktop) {
    // Desktop stores session backups natively on disk; clear any stale WebView localStorage copy so it never fills quota.
    try { localStorage.removeItem(STORE_DOC); } catch (e) { /* ignore */ }
  } else {
    try {
      const d = localStorage.getItem(STORE_DOC);
      if (d) { const j = JSON.parse(d); if (Array.isArray(j.entities) && Array.isArray(j.layers) && j.layers.length) { doc = normalizeDoc(j); restored = j.entities.length > 0; } }
    } catch (e) { /* ignore */ }
  }
  if (!restored && !doc.entities.length && S.newUnit !== 'mm') doc = freshDoc();
  syncUnits();

  refreshStyleControls();
  refreshLayoutTabs();
  tabs[0].doc = doc; tabs[0].fileName = fileName; tabs[0].undo = undoStack; tabs[0].redo = redoStack; renderFileTabs();
  bindField('#rbTextH', 'textHeight');
  bindField('#rbDimH', 'dimHeight');
  bindField('#rbLtScale', 'ltScale');
  window.addEventListener('resize', resize);
  new ResizeObserver(resize).observe(canvas.parentElement);
  resize();
  setModified(false);
  refreshAll(); updatePrompt();
  zoomExtents();
  log('Cadora ready. Type a command (e.g. LINE or L), or click a tool on the ribbon. F1 = command list.', 'echo');
  if (restored) log(`Restored your previous session (${doc.entities.length} objects).`, 'muted');
  else if (!window.WebCADDesktop) {
    idbDocGet().then((d) => {
      if (!d || modified || doc.entities.length || undoStack.some((s) => !s.view) || tabs.length > 1) return;
      try {
        const j = JSON.parse(d);
        if (Array.isArray(j.entities) && Array.isArray(j.layers) && j.layers.length && j.entities.length > 0) {
          doc = normalizeDoc(j);
          tabs[0].doc = doc;
          styleVersion++;
          syncMap(); refreshLayoutTabs(); refreshAll(); zoomExtents();
          log(`Restored your previous session (${doc.entities.length} objects).`, 'muted');
        }
      } catch (e) { /* ignore */ }
    });
  }
  cmdInput.focus();

  window.WebCAD = {
    submit, pinch, get doc() { return doc; }, view, S, selection, openUserGuide, tabsInfo: () => { stashTab(); return tabs.map((t, i) => ({ index: i, name: t.fileName, active: i === activeTab })); }, docOfTab: (i) => (i === activeTab ? doc : tabs[i] && tabs[i].doc), sheets: { open: () => openSheetSet(), newSheet: (t, n) => { const L = newSheet(t, n); updateTitleBlocks(); refreshLayoutTabs(); return L; }, updateTitleBlocks, sheetListTable }, workAnno, annoModel, ucsToW, wToUcs, blockEditInfo: () => blockEdit(), editBlock, undo, redo, zoomExtents, startCommand, log, loadText, openDWGBytes, openDropped,
    /* the window that shows this file, or -1 (names on Windows do not tell capitals apart) */
    tabOfPath: (p) => { const same = (a) => (/\\/.test(a) ? a.replace(/^\\\\\?\\/, '').toLowerCase() : a); return p ? tabs.findIndex((t) => t.path && same(t.path) === same(p)) : -1; },
    saveNative: (as, dwg) => {
      const tab = tabs[activeTab];
      const format = dwg ? SAVE_TYPES[0] : (!as && typeFor(tab)) || SAVE_TYPES.find(t => t.id === 'wcad');
      return writeAs(format, fileName, as ? null : tab.path);
    },
    get fileName() { return fileName; },
    json: () => JSON.stringify({ app: 'WebCAD', version: 3, ...doc }, null, 1),
    dxf2000: () => IO.toDXF2000(doc),
    markSaved: (name) => {
      fileName = String(name == null ? fileName : name).replace(/\.(wcad\.json|json|dxf|dwg)$/i, '');
      setModified(false);
      if (window.WebCADDesktop) window.WebCADDesktop.discardBackup(tabs[activeTab].id);
      if (window.CadoraUX) { CadoraUX.recordRecentDoc(fileName, tabs[activeTab].path); CadoraUX.logActivity('Saved', tabs[activeTab].path || fileName); }
    },
    get path() { return tabs[activeTab].path; },
    set path(v) { tabs[activeTab].path = v; renderFileTabs(); },
    get tabId() { return tabs[activeTab].id; },
    /* while a command runs, the drawing as it was after its last finished step */
    dirtyTabs: () => { stashTab(); return tabs.filter((t) => t.modified).map((t) => ({ id: t.id, name: t.fileName, json: cmd && t === tabs[activeTab] ? '{"app":"WebCAD","version":3,' + cmd.snapshot.slice(1) : JSON.stringify({ app: 'WebCAD', version: 3, ...t.doc }) })); },
    openRecovered: (name, json) => { try { const j = JSON.parse(json); openInNewTab(j, name + ' (recovered)', null, true); return true; } catch (e) { log('Could not recover ' + name + ': ' + e.message, 'err'); return false; } },
    newDrawing, switchTab, closeTab, saveAll, get tabCount() { return tabs.length; },
    api, recordChange, areasPDF, refreshAll, runGen, cancelCommand, togglePalette, showHistory, listed,
    isImmediate: (n) => Object.prototype.hasOwnProperty.call(IMMEDIATE, n),
    /* the text being written now */
    textEdit: { active: () => !!textEd, insert: (t) => { if (textEd && textEd.rich) { richEd.focus(); richEd.insert(t); } else if (textEd) { edTa.focus(); edTa.setRangeText(t, edTa.selectionStart, edTa.selectionEnd, 'end'); edTa.dispatchEvent(new Event('input')); } },
      toggle: (k) => { if (!textEd || !textEd.rich) return false; richEd.focus(); richEd.toggle(k); syncLook(); return true; }, focus: () => { if (textEd) (textEd.rich ? richEd : edTa).focus(); }, close: (ok) => closeTextEditor(ok), get rich() { return textEd && textEd.rich ? richEd : null; } },
    get busy() { return !!cmd; }, get prompt() { return cmd && cmd.req ? promptText() : ''; },
    viewRect: () => api.viewRect(), extents: () => extents(), colorOf, layerOf, newLayer, newLayout, isVisible,
    _int: { oneShot: () => oneShot, askText, clearOneShot: () => { oneShot = null; }, editorSpecFor, applyTextEdit,
      sceneToken: () => `${docTick}|${docEditTick}|${styleVersion}`,
      sync3dCursor: (p3, snapHit3, cx, cy, hvId, hvGrip, heightVal) => {
        const rc = canvas.getBoundingClientRect();
        mouse.inside = true; mouse.sx = cx - rc.left; mouse.sy = cy - rc.top;
        const isSolidCmd = !!(cmd && ((window.View3D && View3D.SOLID_CMDS && View3D.SOLID_CMDS.has(cmd.name)) || ({ BOX:1,WEDGE:1,CYLINDER:1,CONE:1,SPHERE:1,TORUS:1,PYRAMID:1,POLYSOLID:1,EXTRUDE:1,PRESSPULL:1,REVOLVE:1,SWEEP:1,LOFT:1,UNION:1,SUBTRACT:1,INTERSECT:1,INTERFERE:1,SLICE:1,SECTIONPLANE:1,SEPARATE:1,SOLIDEDIT:1,FILLETEDGE:1,CHAMFEREDGE:1,SHELL:1,OFFSETEDGE:1,IMPRINT:1,PROJECTGEOMETRY:1 })[cmd.name]));
        const plane = (cmd && cmd.req && (cmd.req.type === 'point' || cmd.req.type === 'distance' || cmd.req.type === 'angle') && cmd.plane && !isSolidCmd) ? cmd.plane : null;
        const local = (plane && Ent.planeFrom3D) ? Ent.planeFrom3D(plane, p3) : null;
        cursor = local ? { x: local.x, y: local.y, z: 0 } : { x: p3.x, y: p3.y, z: p3.z || 0 };
        snapHit = snapHit3 ? { x: snapHit3[0], y: snapHit3[1], z: snapHit3[2] || 0, type: snapHit3[3], _w: { x: snapHit3[0], y: snapHit3[1], z: snapHit3[2] || 0 } } : null;
        hoverId = hvId || null;
        updateTooltip(heightVal);
        if (window.CadoraUX && CadoraUX.onMove) CadoraUX.onMove(mouse.sx, mouse.sy, hvGrip || null, hoverId);
      },
      showContextMenu,
      feedPoint, step, req: () => cmd && cmd.req, cmd: () => cmd,
      tab: () => tabs[activeTab], tabCount: () => tabs.length,
      startGrip: (g) => { if (g) runGen('GRIP', Commands.GRIP(api, g.id, g.index), { silent: true, plane: g.plane !== undefined ? g.plane : null }); },
      refreshSelectionUI, render, groupMembers, editEntityAt, closeTextEditor, showSnapOverrideMenu,
      hideMenus, ptModType: () => (ptMod ? ptMod.type : null),
      /* a temporary track point clicked in the 3D view (world point); it changes neither the command nor its plane */
      trackPoint: (w) => { ptMod = null; const l = cmd && cmd.plane ? Ent.planeFrom3D(cmd.plane, w) : w; toggleTracked({ x: l.x, y: l.y, _w: { x: w.x, y: w.y, z: w.z || 0 } }); updatePrompt(); },
      tracked: () => tracked, toggleTracked, findSnapAt, drawSnapMarkerOn: (g, x, y, k) => drawSnapMarker({ k }, g, { x, y }), labelOn: (g, t, x, y, c) => label(t, x, y, c, g),
      w2s, s2w, pickAllAt, gripAt, selectDone, hoverId: () => hoverId, setHoverHighlight: (id) => { hoverId = id; render(); },
      typeNames: TYPE_NAMES, setWorkspace, jobStart, jobEnd, applyUiTheme, saveSettings: autosave, openSettingsTab, render, proxyEnts: () => proxyEnts(),
    },
  };
  setTimeout(() => {
    try {
      if (window.View3D) {
        if (View3D.setQuality) View3D.setQuality(S.view3dQuality === 'standard' ? 'standard' : 'enhanced', true);
        if (View3D.labelMenus) View3D.labelMenus();
      }
    } catch (e) { /* ignore */ }
  }, 0);
})();
