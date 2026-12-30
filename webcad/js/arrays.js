// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Cadora — ARRAY, ARRAYRECT, ARRAYPOLAR, ARRAYPATH and ARRAYEDIT, working the way CAD users expect:
 *  - ARRAY asks for the array type; each type makes a default array at once (rectangular 4 columns x
 *    3 rows, polar 6 items over 360°, path items along the whole path) so you see it straight away;
 *  - then "Select grip to edit array or [options] <eXit>": drag the array's grips, type an option, or
 *    change the numbers in the Array Creation panel (Columns / Rows / Items with Between and Total);
 *  - Enter, eXit or Close Array finishes. With Associative off the result is separate copies.
 * The array is an insert of an anonymous block with e.arr parameters (see entities.js arrMatrices). */
'use strict';
(() => {
  if (typeof Commands === 'undefined') return;
  const W = () => window.WebCAD;
  const P = (x, y) => ({ x, y });
  const req = (type, prompt, o = {}) => ({ type, prompt, ...o });
  const opt = (r) => (r && r.option) || null;
  const isPt = (r) => r && typeof r.x === 'number';
  const f = (v) => Ent.fmt(v);
  const num = (v) => typeof v === 'number' && isFinite(v);
  const MAX_ITEMS = 10000;

  function bboxOf(ents) {
    let bb = null;
    for (const e of ents) { const b = Ent.bbox(e); bb = bb ? { x1: Math.min(bb.x1, b.x1), y1: Math.min(bb.y1, b.y1), x2: Math.max(bb.x2, b.x2), y2: Math.max(bb.y2, b.y2) } : { ...b }; }
    return bb || { x1: 0, y1: 0, x2: 0, y2: 0 };
  }
  function* selectObjects(api) {
    const ids = yield req('select', 'Select objects');
    if (!ids || !ids.length) { api.log('Nothing selected.'); return null; }
    const ok = ids.filter((id) => api.editable(id));
    if (ok.length < ids.length) api.log(`${ids.length - ok.length} object(s) on locked layers were ignored.`);
    return ok.length ? ok : null;
  }
  /* the source objects go into an anonymous block that one insert repeats */
  function makeArray(api, orig, arr, base) {
    const blocks = api.blocks();
    let i = 1; while (blocks[`*A${i}`]) i++;
    const name = `*A${i}`;
    api.defineBlock(name, { base: P(base.x, base.y), ents: orig.map((e) => { const t = Ent.clone(e); delete t.id; return t; }) });
    orig.forEach((e) => api.remove(e.id));
    const layer = orig.every((e) => e.layer === orig[0].layer) ? orig[0].layer : undefined;
    return api.add({ type: 'insert', name, x: base.x, y: base.y, sx: 1, sy: 1, rot: 0, arr, ...(layer ? { layer } : {}) });
  }
  /* an array that should not stay associative becomes separate copies of the source objects */
  function explodeArray(api, id) {
    const e = api.get(id); if (!e || !e.arr) return 0;
    const def = api.blocks()[e.name]; if (!def) return 0;
    const parts = Ent.children(e) || [], planes = Ent.arrLevelPlanes ? Ent.arrLevelPlanes(e) : [null];
    let n = 0;
    planes.forEach((pl) => parts.forEach((c) => {   // one copy per level, lifted onto its level plane
      const t = Ent.clone(c); delete t.id;
      if (pl && t.type === 'poly3d') t.pts = t.pts.map((p) => Ent.spaceOf(pl, p)); else if (pl && t.type !== 'solid') { t.plane = JSON.parse(JSON.stringify(Ent.planeIn(pl, t))); if (t.type !== 'helix') delete t.z; }
      api.add(t); n++;
    }));
    api.remove(id);
    const b = { ...api.blocks() }; delete b[e.name];
    W().doc.blocks = b; api.markDirty();
    return n;
  }
  const levels = (a) => Math.max(1, a.levels | 0);
  const count = (a) => (a.kind === 'rect' ? Math.max(1, a.rows | 0) * Math.max(1, a.cols | 0) : Math.max(1, a.n | 0) * Math.max(1, a.rows | 0)) * levels(a);
  const isFull = (a) => Math.abs(Math.abs(a.fill) - 360) < 1e-9;
  const between = (a) => (isFull(a) || a.n < 2 ? a.fill / a.n : a.fill / (a.n - 1));
  function pathLen(a) { let L = 0; for (let i = 1; i < a.pts.length; i++) L += G.dist(a.pts[i - 1], a.pts[i]); return L; }
  function pathPts(path) {
    if (path.type === 'line') return [P(path.x1, path.y1), P(path.x2, path.y2)];
    if (path.type === 'pline') { const pts = Ent.plineFlat(path); if (path.closed) pts.push(pts[0]); return pts; }
    if (path.type === 'spline') return Ent.splinePts(path);
    if (path.type === 'arc' || path.type === 'circle' || path.type === 'ellipse') return Ent.tess(Ent.prims(path)[0]);
    return null;
  }
  // fill the whole path with items `ds` apart (Measure)
  const fitCount = (a) => Math.max(1, Math.min(MAX_ITEMS, Math.floor(pathLen(a) / a.ds + 1e-9) + 1));

  /* ---------- the Array Creation panel ---------- */
  const UI = (() => {
    let box = null, state = null;
    const fx = (v) => (num(v) ? String(+(+v).toFixed(6)) : '');
    function build() {
      box = document.createElement('div');
      box.id = 'palArray'; box.className = 'palette arr-panel'; box.hidden = true;
      box.innerHTML = `<div class="pal-head"><span id="arTitle">ARRAY CREATION</span><button class="pal-close" title="Close Array (Enter)">×</button></div>
        <div class="pal-body arr-body">
          <div class="arr-group"><div class="arr-gt" id="arTypeL">Type</div><div class="arr-type" id="arType"></div></div>
          <div class="arr-group"><div class="arr-gt" id="arG1">Columns</div>
            <label><span id="arL1">Columns:</span><input id="arN1" type="number" step="1" min="1"></label>
            <label><span>Between:</span><input id="arB1" type="text" inputmode="decimal" autocomplete="off"></label>
            <label><span>Total:</span><input id="arT1" type="text" inputmode="decimal" autocomplete="off"></label></div>
          <div class="arr-group"><div class="arr-gt">Rows</div>
            <label><span>Rows:</span><input id="arN2" type="number" step="1" min="1"></label>
            <label><span>Between:</span><input id="arB2" type="text" inputmode="decimal" autocomplete="off"></label>
            <label><span>Total:</span><input id="arT2" type="text" inputmode="decimal" autocomplete="off"></label></div>
          <div class="arr-group"><div class="arr-gt">Levels</div>
            <label><span>Levels:</span><input id="arN3" type="number" step="1" min="1"></label>
            <label><span>Between:</span><input id="arB3" type="text" inputmode="decimal" autocomplete="off"></label>
            <label><span>Total:</span><input id="arT3" type="text" inputmode="decimal" autocomplete="off"></label></div>
          <div class="arr-group arr-props"><div class="arr-gt">Properties</div>
            <div class="arr-btns">
              <button id="arAssoc" class="arr-tog" title="One editable array object, or separate copies">Associative</button>
              <button id="arBase" class="arr-tog" title="Specify the base point of the array">Base Point</button>
              <button id="arRot" class="arr-tog" title="Turn the items as they go round">Rotate Items</button>
              <button id="arDir" class="arr-tog" title="Counterclockwise or clockwise">Direction</button>
              <button id="arTan" class="arr-tog" title="Direction of the items relative to the start of the path">Tangent Direction</button>
              <button id="arAlign" class="arr-tog" title="Turn each item to follow the path">Align Items</button>
              <select id="arMethod" title="Measure: items a fixed distance apart; Divide: items spread over the whole path"><option value="measure">Measure</option><option value="divide">Divide</option></select>
            </div></div>
          <div class="arr-group arr-close"><button id="arClose" class="btn primary" title="Finish (Enter)">Close Array</button></div>
        </div>`;
      document.body.appendChild(box);
      const send = (v) => { const I = W()._int; if (I && I.step) I.step(v); };
      const patch = (p) => send({ arrSet: p });
      const val = (id) => Ent.read(box.querySelector('#' + id).value);
      const on = (id, fn) => box.querySelector('#' + id).addEventListener('change', () => { if (!state) return; const v = val(id); if (num(v)) fn(v, state.arr); else fill(); });
      // group 1: rect = columns; polar = items (between / fill in degrees); path = items
      on('arN1', (v, a) => patch(a.kind === 'rect' ? { cols: Math.max(1, Math.round(v)) } : { n: Math.max(1, Math.round(v)) }));
      on('arB1', (v, a) => {
        if (a.kind === 'rect') patch({ dx: v });
        else if (a.kind === 'polar') patch({ _between: v });
        else patch({ method: 'measure', ds: Math.max(1e-9, Math.abs(v)) });
      });
      on('arT1', (v, a) => {
        if (a.kind === 'rect') { if (a.cols > 1) patch({ dx: v / (a.cols - 1) }); }
        else if (a.kind === 'polar') patch({ fill: Math.max(-360, Math.min(360, v)) });
        else if (a.n > 1) patch({ method: 'measure', ds: Math.max(1e-9, Math.abs(v) / (a.n - 1)) });
      });
      on('arN2', (v) => patch({ rows: Math.max(1, Math.round(v)) }));
      on('arN3', (v, a) => patch({ levels: Math.max(1, Math.round(v)), ...(a.dz ? {} : { dz: state.defGap }) }));
      on('arB3', (v) => patch({ dz: v }));
      on('arT3', (v, a) => { const L = Math.max(1, a.levels | 0); if (L > 1) patch({ dz: v / (L - 1) }); });
      on('arB2', (v, a) => patch(a.kind === 'rect' ? { dy: v } : { dr: v }));
      on('arT2', (v, a) => { const R = Math.max(1, a.rows | 0); if (R > 1) patch(a.kind === 'rect' ? { dy: v / (R - 1) } : { dr: v / (R - 1) }); });
      box.querySelector('#arMethod').addEventListener('change', (ev) => { if (state) patch(ev.target.value === 'measure' ? { method: 'measure', ds: state.arr.ds || pathLen(state.arr) / Math.max(1, (state.arr.n | 0) - 1) } : { method: 'divide' }); });
      box.querySelector('#arAssoc').addEventListener('click', () => state && patch({ _assoc: !state.assoc }));
      box.querySelector('#arRot').addEventListener('click', () => state && patch({ rotate: state.arr.rotate === false }));
      box.querySelector('#arAlign').addEventListener('click', () => state && patch({ align: state.arr.align === false }));
      box.querySelector('#arDir').addEventListener('click', () => state && patch({ fill: -state.arr.fill }));
      box.querySelector('#arBase').addEventListener('click', () => state && send({ option: 'Base point' }));
      box.querySelector('#arTan').addEventListener('click', () => state && send({ option: 'Tangent direction' }));
      box.querySelector('#arClose').addEventListener('click', () => state && send({ option: 'eXit' }));
      box.querySelector('.pal-close').addEventListener('click', () => state && send({ option: 'eXit' }));
      // Enter in a field applies it (change) and keeps the focus there; Esc goes back to the drawing
      box.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' && ev.target.tagName === 'INPUT') { ev.preventDefault(); ev.target.blur(); }
        if (ev.key === 'Escape') { ev.target.blur && ev.target.blur(); }
        ev.stopPropagation();
      });
    }
    function show(el, yes) { el.style.display = yes ? '' : 'none'; }
    function fill() {
      if (!box || !state) return;
      const a = state.arr, $ = (id) => box.querySelector('#' + id);
      const set = (id, v) => { const el = $(id); if (document.activeElement !== el) el.value = fx(v); };
      $('arTitle').textContent = state.creating ? 'ARRAY CREATION' : 'ARRAY';
      $('arType').textContent = a.kind === 'rect' ? 'Rectangular' : a.kind === 'polar' ? 'Polar' : 'Path';
      if (a.kind === 'rect') {
        $('arG1').textContent = 'Columns'; $('arL1').textContent = 'Columns:';
        set('arN1', a.cols); set('arB1', a.dx); set('arT1', a.dx * (a.cols - 1));
        set('arN2', a.rows); set('arB2', a.dy); set('arT2', a.dy * (a.rows - 1));
      } else {
        $('arG1').textContent = 'Items'; $('arL1').textContent = 'Items:';
        set('arN1', a.n);
        if (a.kind === 'polar') { set('arB1', between(a)); set('arT1', a.fill); }
        else { const L = pathLen(a), d = a.method === 'measure' ? a.ds : (a.closed ? L / a.n : L / Math.max(1, a.n - 1)); set('arB1', d); set('arT1', d * (a.n - 1)); }
        const R = Math.max(1, a.rows | 0); set('arN2', R); set('arB2', a.dr || 0); set('arT2', (a.dr || 0) * (R - 1));
      }
      { const L = Math.max(1, a.levels | 0); set('arN3', L); set('arB3', a.dz || state.defGap); set('arT3', (a.dz || state.defGap) * (L - 1)); }
      $('arB3').title = 'Distance between levels (along Z, the normal of the drawing plane)';
      $('arB1').title = a.kind === 'polar' ? 'Angle between items (degrees)' : 'Distance between items';
      $('arT1').title = a.kind === 'polar' ? 'Angle to fill (degrees, + counterclockwise, - clockwise)' : 'Distance between the first and the last item';
      $('arT1').disabled = a.kind === 'path' && a.method !== 'measure';
      $('arB1').disabled = a.kind === 'path' && a.method !== 'measure';
      show($('arRot'), a.kind === 'polar'); show($('arDir'), a.kind === 'polar');
      show($('arTan'), a.kind === 'path'); show($('arAlign'), a.kind === 'path'); show($('arMethod'), a.kind === 'path');
      $('arAssoc').classList.toggle('on', !!state.assoc);
      $('arRot').classList.toggle('on', a.rotate !== false);
      $('arAlign').classList.toggle('on', a.align !== false);
      $('arDir').textContent = a.fill < 0 ? 'Direction: CW' : 'Direction: CCW';
      $('arMethod').value = a.method === 'measure' ? 'measure' : 'divide';
      show($('arAssoc'), state.creating);
    }
    return {
      open(st) {
        if (!box) build();
        state = st;
        const was = box.hidden;
        box.hidden = false;
        if (was) { const z = [...document.querySelectorAll('.palette, .askbox, .about-box')].reduce((m, b) => Math.max(m, parseInt(b.style.zIndex, 10) || 0), 30); box.style.zIndex = String(z + 1); }
        fill();
        // over the ribbon, in the middle (unless the user has moved it)
        if (was && box.dataset.dragFixed !== '1') box.style.left = Math.max(8, Math.round((window.innerWidth - box.offsetWidth) / 2)) + 'px';
      },
      refresh() { fill(); },
      close() { state = null; if (box) box.hidden = true; },
    };
  })();

  /* ---------- editing loop shared by every array type ---------- */
  const OPTS = {
    rect: ['ASsociative', 'Base point', 'COUnt', 'Spacing', 'COLumns', 'Rows', 'Levels', 'eXit'],
    polar: ['ASsociative', 'Base point', 'Items', 'Angle between', 'Fill angle', 'ROWs', 'Levels', 'ROTate items', 'eXit'],
    path: ['ASsociative', 'Method', 'Base point', 'Tangent direction', 'Items', 'Rows', 'Levels', 'Align items', 'eXit'],
  };
  const lvText = (a) => (levels(a) > 1 ? `, ${levels(a)} levels ${f(a.dz)} apart` : '');
  function describe(a) { return describe0(a) + lvText(a); }
  function describe0(a) {
    if (a.kind === 'rect') return `${a.cols} columns x ${a.rows} rows, ${f(a.dx)} x ${f(a.dy)} apart`;
    if (a.kind === 'polar') return `${a.n} items over ${f(a.fill)}° (${f(between(a))}° apart)${(a.rows | 0) > 1 ? `, ${a.rows} rows ${f(a.dr)} apart` : ''}`;
    return `${a.n} items ${a.method === 'measure' ? f(a.ds) + ' apart' : 'divided along the path'}${(a.rows | 0) > 1 ? `, ${a.rows} rows ${f(a.dr)} apart` : ''}`;
  }

  function* editLoop(api, id, creating) {
    const st = { creating, assoc: api.S.arrayAssoc !== false, arr: (api.get(id) || {}).arr, defGap: defRowGap(api, id) };
    const cur = () => api.get(id);
    const apply = (p) => {
      const e = cur(); if (!e) return false;
      const a = { ...e.arr, ...p };
      if (a.kind === 'rect') { a.rows = Math.max(1, a.rows | 0); a.cols = Math.max(1, a.cols | 0); }
      else { a.n = Math.max(1, a.n | 0); a.rows = Math.max(1, a.rows | 0); }
      if (a.kind === 'polar') a.fill = Math.max(-360, Math.min(360, a.fill));
      a.levels = Math.max(1, a.levels | 0);
      if (count(a) > MAX_ITEMS) { api.log(`Too many items (more than ${MAX_ITEMS}).`, 'err'); return false; }
      api.replace(id, { ...e, arr: a });
      return true;
    };
    const setBetweenPolar = (a, d) => {     // angle between items, number of items kept
      if (!num(d) || Math.abs(d) < 1e-9) return;
      let fill = d * (a.n - 1);
      if (Math.abs(Math.abs(fill + d) - 360) < 1e-6) fill = Math.sign(d) * 360;          // the items close the circle
      else if (Math.abs(fill) > 360) { api.log('The items do not fit in 360°; fewer items are used.'); const n = Math.max(1, Math.floor(360 / Math.abs(d)) + 1); apply({ n, fill: d * (n - 1) }); return; }
      apply({ fill });
    };
    const handlePatch = (p) => {
      const a = cur().arr, q = { ...p };
      if ('_assoc' in q) { st.assoc = !!q._assoc; delete q._assoc; api.log(st.assoc ? 'Associative: the array stays one editable object.' : 'Not associative: the items become separate objects when you close the array.'); }
      if ('_between' in q) { setBetweenPolar(a, q._between); delete q._between; }
      if (a.kind === 'path' && q.method === 'measure' && q.ds && !('n' in q)) q.n = fitCount({ ...a, ...q });   // spacing changed: fill the path
      if (Object.keys(q).length) apply(q);
    };
    // grips: the insertion point moves the array, the others change spacing / counts (entities.js arrGrips)
    const pickGrip = (p) => {
      const tol = api.pxToWorld(10);
      let best = null;
      for (const g of Ent.grips(cur())) { const d = G.dist(g, p); if (d <= tol && (!best || d < best.d)) best = { g, d }; }
      return best && best.g;
    };
    api.gripIds = new Set([id]);
    UI.open(st);
    try {
      for (;;) {
        const e = cur(); if (!e || !e.arr) return;
        st.arr = e.arr; UI.refresh();
        api.gripIds = new Set([id]);
        const opts = creating ? OPTS[e.arr.kind].slice() : OPTS[e.arr.kind].filter((o) => o !== 'ASsociative');
        if (!creating) opts.splice(opts.length - 1, 0, 'Source');
        const r = yield req('point', `Select grip to edit array or [${opts.join('/')}] <eXit>`, { options: opts, default: { option: 'eXit' }, noSnap: true, noOrtho: true });
        if (r == null || opt(r) === 'eXit') break;
        if (r.arrSet) { handlePatch(r.arrSet); continue; }
        const a = e.arr, o = opt(r);
        if (isPt(r)) {
          const g = pickGrip(r);
          if (!g) { api.log('Select a grip of the array, or an option.'); continue; }
          api.gripIds = null;
          api.preview = (c) => { const t = Ent.clone(cur()); g.move(t, c); return Ent.children(t).map((x) => ({ ...x, _color: '#f2c66d' })); };
          const p = yield req('point', 'Specify the new grip position', { base: P(g.x, g.y) });
          api.preview = null;
          if (isPt(p)) { const t = Ent.clone(cur()); g.move(t, p); if (count(t.arr) > MAX_ITEMS) api.log('Too many items.', 'err'); else api.replace(id, t); }
          continue;
        }
        if (o === 'ASsociative') {
          const k = yield req('keyword', `Create associative array [Yes/No] <${st.assoc ? 'Yes' : 'No'}>`, { options: ['Yes', 'No'], default: { option: st.assoc ? 'Yes' : 'No' } });
          if (opt(k)) handlePatch({ _assoc: opt(k) === 'Yes' });
          continue;
        }
        if (o === 'Source') { api.log('Edit the source objects in the Block Editor; BSAVE updates every item.'); setTimeout(() => W().startCommand('BEDIT:' + cur().name.toUpperCase()), 0); return; }
        if (o === 'Base point') {
          const bp = yield req('point', 'Specify base point');
          if (!isPt(bp)) continue;
          setBase(api, id, bp);
          continue;
        }
        if (a.kind === 'rect') {
          if (o === 'COUnt') {
            const c = yield req('number', `Enter number of columns <${a.cols}>`, { default: a.cols }); if (!num(c)) continue;
            const rr = yield req('number', `Enter number of rows <${a.rows}>`, { default: a.rows }); if (!num(rr)) continue;
            apply({ cols: Math.round(c), rows: Math.round(rr) }); continue;
          }
          if (o === 'Spacing') {
            const d = yield req('distance', `Specify the distance between columns or [Unit cell] <${f(a.dx)}>`, { default: a.dx, options: ['Unit cell'] });
            if (opt(d) === 'Unit cell') {
              const c1 = yield req('point', 'Specify first corner'); if (!isPt(c1)) continue;
              api.preview = (c) => [{ type: 'pline', closed: true, pts: [c1, P(c.x, c1.y), c, P(c1.x, c.y)] }];
              const c2 = yield req('point', 'Specify other corner', { base: c1 }); api.preview = null; if (!isPt(c2)) continue;
              if (Math.abs(c2.x - c1.x) > 1e-9 && Math.abs(c2.y - c1.y) > 1e-9) apply({ dx: c2.x - c1.x, dy: c2.y - c1.y });
              continue;
            }
            if (!num(d)) continue;
            const d2 = yield req('distance', `Specify the distance between rows <${f(a.dy)}>`, { default: a.dy }); if (!num(d2)) continue;
            apply({ dx: d, dy: d2 }); continue;
          }
          if (o === 'COLumns' || o === 'Rows') {
            const isC = o === 'COLumns', n0 = isC ? a.cols : a.rows, d0 = isC ? a.dx : a.dy, word = isC ? 'columns' : 'rows';
            const n = yield req('number', `Enter the number of ${word} <${n0}>`, { default: n0 }); if (!num(n)) continue;
            const N = Math.max(1, Math.round(n));
            const d = yield req('distance', `Specify the distance between ${word} or [Total] <${f(d0)}>`, { default: d0, options: ['Total'] });
            let dd = d;
            if (opt(d) === 'Total') { const t = yield req('distance', `Specify the distance between the first and last ${word.slice(0, -1)} <${f(d0 * (N - 1))}>`, { default: d0 * (N - 1) }); if (!num(t)) continue; dd = N > 1 ? t / (N - 1) : d0; }
            if (!num(dd)) continue;
            apply(isC ? { cols: N, dx: dd } : { rows: N, dy: dd }); continue;
          }
        }
        if (o === 'ROWs' || (o === 'Rows' && a.kind !== 'rect')) {
          const R0 = Math.max(1, a.rows | 0), d0 = a.dr || defRowGap(api, id);
          const n = yield req('number', `Enter number of rows <${R0}>`, { default: R0 }); if (!num(n)) continue;
          const N = Math.max(1, Math.round(n));
          const d = yield req('distance', `Specify the distance between rows or [Total] <${f(d0)}>`, { default: d0, options: ['Total'] });
          let dd = d;
          if (opt(d) === 'Total') { const t = yield req('distance', `Specify the distance between the first and last row <${f(d0 * (N - 1))}>`, { default: d0 * (N - 1) }); if (!num(t)) continue; dd = N > 1 ? t / (N - 1) : d0; }
          if (!num(dd)) continue;
          apply({ rows: N, dr: dd }); continue;
        }
        if (o === 'Levels') {
          const L0 = levels(a), d0 = a.dz || st.defGap;
          const n = yield req('number', `Enter the number of levels <${L0}>`, { default: L0 }); if (!num(n)) continue;
          const N = Math.max(1, Math.round(n));
          const d = yield req('distance', `Specify the distance between levels or [Total] <${f(d0)}>`, { default: d0, options: ['Total'] });
          let dd = d;
          if (opt(d) === 'Total') { const t = yield req('distance', `Specify the distance between the first and last level <${f(d0 * (N - 1))}>`, { default: d0 * (N - 1) }); if (!num(t)) continue; dd = N > 1 ? t / (N - 1) : d0; }
          if (!num(dd)) continue;
          apply({ levels: N, dz: dd });
          if (N > 1) api.log('Levels are stacked along Z: see them in a 3D view (Orientation cube or VIEW → SE Isometric).');
          continue;
        }
        if (a.kind === 'polar') {
          if (o === 'Items') { const n = yield req('number', `Enter number of items in array <${a.n}>`, { default: a.n }); if (num(n)) apply({ n: Math.max(1, Math.round(n)) }); continue; }
          if (o === 'Angle between') { const d = yield req('number', `Specify the angle between items <${f(between(a))}>`, { default: between(a) }); if (num(d)) setBetweenPolar(a, d); continue; }
          if (o === 'Fill angle') { const d = yield req('number', `Specify the angle to fill (+=ccw, -=cw) <${f(a.fill)}>`, { default: a.fill }); if (num(d) && Math.abs(d) > 1e-9) apply({ fill: d }); continue; }
          if (o === 'ROTate items') { const k = yield req('keyword', `Rotate arrayed items? [Yes/No] <${a.rotate === false ? 'No' : 'Yes'}>`, { options: ['Yes', 'No'], default: { option: a.rotate === false ? 'No' : 'Yes' } }); if (opt(k)) apply({ rotate: opt(k) === 'Yes' }); continue; }
        }
        if (a.kind === 'path') {
          if (o === 'Method') {
            const k = yield req('keyword', `Enter path method [Divide/Measure] <${a.method === 'measure' ? 'Measure' : 'Divide'}>`, { options: ['Divide', 'Measure'], default: { option: a.method === 'measure' ? 'Measure' : 'Divide' } });
            if (opt(k) === 'Divide') apply({ method: 'divide' });
            else if (opt(k) === 'Measure') { const ds = a.ds || pathLen(a) / Math.max(1, a.n - 1); apply({ method: 'measure', ds, n: Math.min(a.n, fitCount({ ...a, ds })) }); }
            continue;
          }
          if (o === 'Items') {
            if (a.method === 'measure') {
              const d = yield req('distance', `Specify the distance between items along path <${f(a.ds)}>`, { default: a.ds }); if (!num(d) || d <= 1e-9) continue;
              const fit = fitCount({ ...a, ds: d });
              const n = yield req('number', `Specify number of items or [Fill entire path] <${fit}>`, { default: fit, options: ['Fill entire path'] });
              apply({ ds: d, n: opt(n) === 'Fill entire path' || !num(n) ? fit : Math.max(1, Math.min(fit, Math.round(n))) });
            } else {
              const n = yield req('number', `Enter number of items along path <${a.n}>`, { default: a.n }); if (num(n)) apply({ n: Math.max(1, Math.round(n)) });
            }
            continue;
          }
          if (o === 'Tangent direction') {
            const p1 = yield req('point', 'Specify first point of tangent vector or [Normal]', { options: ['Normal'] });
            if (opt(p1) === 'Normal') { const t0 = Math.atan2(a.pts[1].y - a.pts[0].y, a.pts[1].x - a.pts[0].x); apply({ tan: t0 - Math.PI / 2 }); continue; }
            if (!isPt(p1)) continue;
            const p2 = yield req('point', 'Specify second point of tangent vector', { base: p1 }); if (!isPt(p2) || G.dist(p1, p2) < 1e-12) continue;
            const inv = invOf(cur()), q1 = G.ap(inv, p1), q2 = G.ap(inv, p2);
            apply({ tan: Math.atan2(q2.y - q1.y, q2.x - q1.x) }); continue;
          }
          if (o === 'Align items') { const k = yield req('keyword', `Align arrayed items to the path? [Yes/No] <${a.align === false ? 'No' : 'Yes'}>`, { options: ['Yes', 'No'], default: { option: a.align === false ? 'No' : 'Yes' } }); if (opt(k)) apply({ align: opt(k) === 'Yes' }); continue; }
        }
      }
    } finally {
      UI.close();
      api.gripIds = null; api.preview = null;
      const e = cur();
      if (e && e.arr) {
        if (creating && !st.assoc) { const n = count(e.arr); explodeArray(api, id); api.log(`Array of ${n} items created as separate objects.`); }
        else api.log(`${creating ? 'Associative array created' : 'Array'}: ${describe(e.arr)}.${creating ? ' Double-click it (or ARRAYEDIT) to change it.' : ''}`);
      }
    }
  }
  function invOf(e) {
    const def = W().doc.blocks[e.name], base = (def && def.base) || P(0, 0);
    const co = Math.cos(e.rot || 0), si = Math.sin(e.rot || 0), sx = e.sx == null ? 1 : e.sx, sy = e.sy == null ? 1 : e.sy;
    const a = co * sx, b = si * sx, c = -si * sy, d = co * sy, m = [a, b, c, d, e.x - (a * base.x + c * base.y), e.y - (b * base.x + d * base.y)];
    const det = m[0] * m[3] - m[1] * m[2], A = m[3] / det, B = -m[1] / det, C = -m[2] / det, D = m[0] / det;
    return [A, B, C, D, -(A * m[4] + C * m[5]), -(B * m[4] + D * m[5])];
  }
  const defRowGap = (api, id) => { const e = api.get(id), def = W().doc.blocks[e.name]; const b = bboxOf(def ? def.ents : []); return Math.max(b.x2 - b.x1, b.y2 - b.y1) * 1.5 || 10; };
  /* Base point: rectangular arrays only move their grip (the items stay); polar and path arrays place
     the items relative to the new base point (a path array puts the base point on the path) */
  function setBase(api, id, bp) {
    const e = api.get(id), def = W().doc.blocks[e.name]; if (!def) return;
    const q = G.ap(invOf(e), bp);
    if (e.arr.kind === 'rect') {   // same placement, the insertion point (grip) is now at bp
      W().doc.blocks = { ...W().doc.blocks, [e.name]: { ...def, base: q } };
      api.replace(id, { ...e, x: bp.x, y: bp.y });
    } else api.replace(id, { ...e, arr: { ...e.arr, bx: q.x, by: q.y } });
    api.markDirty();
  }

  /* ---------- the commands ---------- */
  function* ARRAYRECT(api, preIds) {
    const ids = preIds || (yield* selectObjects(api)); if (!ids) return;
    const orig = ids.map((i) => api.get(i)), bb = bboxOf(orig);
    const w = bb.x2 - bb.x1, h = bb.y2 - bb.y1, s = Math.max(w, h) || 10;
    const dx = +((w || s) * 1.5).toFixed(6), dy = +((h || s) * 1.5).toFixed(6);
    const ins = makeArray(api, orig, { kind: 'rect', rows: 3, cols: 4, dx, dy, levels: 1, dz: Math.max(dx, dy) }, P(bb.x1, bb.y1));
    api.log('Type = Rectangular  Associative = ' + (api.S.arrayAssoc !== false ? 'Yes' : 'No'));
    yield* editLoop(api, ins.id, true);
  }
  function* ARRAYPOLAR(api, preIds) {
    const ids = preIds || (yield* selectObjects(api)); if (!ids) return;
    const orig = ids.map((i) => api.get(i)), bb = bboxOf(orig);
    let base = P((bb.x1 + bb.x2) / 2, (bb.y1 + bb.y2) / 2), c;
    api.log('Type = Polar  Associative = ' + (api.S.arrayAssoc !== false ? 'Yes' : 'No'));
    for (;;) {
      const r = yield req('point', 'Specify center point of array or [Base point]', { options: ['Base point'] });
      if (opt(r) === 'Base point') { const b = yield req('point', 'Specify base point'); if (isPt(b)) base = b; continue; }
      if (!isPt(r)) return;
      c = r; break;
    }
    const ins = makeArray(api, orig, { kind: 'polar', n: 6, fill: 360, cx: c.x, cy: c.y, rotate: true, bx: base.x, by: base.y, rows: 1, dr: 0, levels: 1, dz: 0 }, base);
    yield* editLoop(api, ins.id, true);
  }
  function* ARRAYPATH(api, preIds) {
    const ids = preIds || (yield* selectObjects(api)); if (!ids) return;
    api.log('Type = Path  Associative = ' + (api.S.arrayAssoc !== false ? 'Yes' : 'No'));
    let pts;
    for (;;) {
      const r = yield req('entity', 'Select path curve');
      if (!r || !r.id) return;
      if (ids.includes(r.id)) { api.log('The path cannot be one of the arrayed objects.'); continue; }
      pts = pathPts(api.get(r.id));
      if (!pts || pts.length < 2) { api.log('Select a line, polyline, arc, circle, ellipse or spline.'); continue; }
      break;
    }
    const orig = ids.map((i) => api.get(i)), bb = bboxOf(orig);
    const closed = G.dist(pts[0], pts[pts.length - 1]) < 1e-9;
    const tmp = { kind: 'path', pts: pts.map((q) => P(q.x, q.y)) }, L = pathLen(tmp);
    let ds = Math.max(bb.x2 - bb.x1, bb.y2 - bb.y1) * 1.5 || L / 5;
    if (L / ds > 500) ds = L / 500;
    if (ds > L) ds = L / 2;
    // the base point (the middle of the objects) goes on the start of the path; Base point changes it
    const base = P((bb.x1 + bb.x2) / 2, (bb.y1 + bb.y2) / 2);
    const arr = { kind: 'path', pts: tmp.pts, method: 'measure', ds, n: 1, align: true, closed, bx: base.x, by: base.y, rows: 1, dr: 0, levels: 1, dz: 0 };
    arr.n = closed ? Math.max(1, Math.floor(L / ds + 1e-9)) : fitCount(arr);
    const ins = makeArray(api, orig, arr, base);
    yield* editLoop(api, ins.id, true);
  }
  function* ARRAY(api) {
    const ids = yield* selectObjects(api); if (!ids) return;
    const k = yield req('keyword', 'Enter array type [Rectangular/PAth/POlar] <Rectangular>', { options: ['Rectangular', 'PAth', 'POlar'], default: { option: 'Rectangular' } });
    const t = opt(k); if (!t) return;
    if (t === 'POlar') yield* ARRAYPOLAR(api, ids);
    else if (t === 'PAth') yield* ARRAYPATH(api, ids);
    else yield* ARRAYRECT(api, ids);
  }
  function* ARRAYEDIT(api) {
    let e = null;
    const sel = [...W().selection].map((i) => api.get(i)).filter((x) => x && x.type === 'insert' && x.arr);
    if (sel.length) e = sel[0];
    while (!e) {
      const pick = yield req('entity', 'Select array');
      if (!pick || !pick.id) return;
      const x = api.get(pick.id);
      if (x && x.type === 'insert' && x.arr) e = x; else api.log('That is not an associative array (made with ARRAY, ARRAYPOLAR or ARRAYPATH).');
    }
    W().selection.clear && W().selection.clear();
    yield* editLoop(api, e.id, false);
  }

  Object.assign(Commands.defs, {
    ARRAY: [ARRAY, 'Array objects in rows and columns, around a center, or along a path'],
    ARRAYRECT: [ARRAYRECT, 'Rectangular array: objects in rows and columns'],
    ARRAYPOLAR: [ARRAYPOLAR, 'Polar array: objects around a center point'],
    ARRAYPATH: [ARRAYPATH, 'Path array: objects along a path'],
    ARRAYEDIT: [ARRAYEDIT, 'Edit an associative array: grips, counts, spacing, items, rows, source objects'],
  });
  if (Commands.aliases) delete Commands.aliases.ARRAYRECT;
  window.ArrayUI = UI;
})();
