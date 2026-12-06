// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
/* WebCAD — Text to Drawing: describe a drawing in words, any AI provider generates it as JSON,
 * WebCAD validates it, previews it under the cursor and inserts it. Follow-up messages refine it. */
'use strict';

(() => {
  const W = () => window.WebCAD;
  const P = (x, y) => ({ x, y });
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const QUICK_MODE_LABEL = 'Quick mode (may be inaccurate)';
  const EX = () => window.WebCADAIExecute;
  const executeDrawing = (spec) => EX().executeDrawing(spec);
  const verifyDrawing = (spec, ents) => window.WebCADAIVerify.verifyDrawing(spec, ents);
  const proposalCardHTML = (spec) => EX().proposalCardHTML(spec);
  const verifierPanelHTML = (v) => EX().verifierPanelHTML(v);

  /* QUICK MODE (may be inaccurate): legacy AI -> JSON -> convert -> insert pipeline. The default Generate path now uses the precise pipeline. */
  const SYSTEM = `You are a precise CAD drafter. Turn the user's description into a 2D technical drawing for WebCAD.

Reply with ONE JSON object and nothing else, in this format:
{
  "title": "short name",
  "units": "mm",
  "layers": [ { "name": "OUTLINE", "color": 7 } ],
  "entities": [
    { "type": "line", "layer": "OUTLINE", "x1": 0, "y1": 0, "x2": 100, "y2": 0 },
    { "type": "polyline", "layer": "OUTLINE", "points": [[0,0],[100,0],[100,50]], "closed": true },
    { "type": "rect", "layer": "OUTLINE", "x": 0, "y": 0, "w": 100, "h": 50 },
    { "type": "circle", "layer": "HOLES", "cx": 20, "cy": 20, "r": 5 },
    { "type": "arc", "layer": "OUTLINE", "cx": 0, "cy": 0, "r": 30, "start": 0, "end": 90 },
    { "type": "ellipse", "cx": 0, "cy": 0, "rx": 40, "ry": 20, "rotation": 0 },
    { "type": "text", "layer": "TEXT", "x": 0, "y": -10, "height": 3.5, "text": "PLATE", "rotation": 0, "align": "left" },
    { "type": "dim", "layer": "DIMS", "x1": 0, "y1": 0, "x2": 100, "y2": 0, "offset": -10 },
    { "type": "hatch", "layer": "HATCH", "points": [[0,0],[10,0],[10,10],[0,10]], "pattern": "ANSI31", "scale": 1 }
  ],
  "notes": "assumptions you made"
}

Rules:
- Coordinates in millimetres (unless the user asks for other units); X to the right, Y up; put the lower-left of the design near 0,0.
- Angles in degrees, counter-clockwise from +X. Arcs go counter-clockwise from "start" to "end".
- "dim" is a dimension between two points; "offset" moves the dimension line to the left of the direction point1→point2 (negative = right). Add the main overall dimensions and key feature sizes.
- Hatch patterns: SOLID, ANSI31, ANSI32, ANSI37, BRICK, NET, LINE, DOTS, DASH, SQUARE.
- Colours are AutoCAD colour numbers (1 red, 2 yellow, 3 green, 4 cyan, 5 blue, 6 magenta, 7 white/black, 8 grey). Use layers sensibly (e.g. OUTLINE, HOLES, CENTER, DIMS, TEXT, WALLS, DOORS, WINDOWS, FURNITURE).
- Use real-world proportions and standard sizes (e.g. walls 100–250 mm, doors 800–900 mm, bolt holes to standard sizes).
- Be accurate: tangent lines must meet arcs exactly, closed shapes must close, holes must be inside parts.
- At most 3000 entities. If something is ambiguous, ask a short question instead of guessing; explain interpretation choices in "notes".
- When asked to change a previous drawing, return the COMPLETE updated drawing, not just the changes.`;

  /* ---------- validation: JSON from the model -> WebCAD entities ---------- */
  const num = (v) => (typeof v === 'number' && isFinite(v) ? v : (typeof v === 'string' && v.trim() !== '' && isFinite(+v) ? +v : null));
  const pts = (arr) => (Array.isArray(arr) ? arr.map((q) => (Array.isArray(q) ? P(num(q[0]), num(q[1])) : q && typeof q === 'object' ? P(num(q.x), num(q.y)) : null)).filter((q) => q && q.x != null && q.y != null) : []);
  const layerName = (s) => (String(s || '0').replace(/[<>/\\":;?*|=`,]/g, '_').trim().slice(0, 60) || '0');
  const PATTERNS = ['SOLID', 'ANSI31', 'ANSI32', 'ANSI33', 'ANSI37', 'BRICK', 'NET', 'LINE', 'DOTS', 'DASH', 'SQUARE'];

  function convert(spec) {
    if (!spec || typeof spec !== 'object') throw new Error('No drawing in the reply.');
    const list = Array.isArray(spec.entities) ? spec.entities.slice(0, 3000) : [];
    const out = [], warnings = [];
    let size = 0;
    for (const e of list) for (const k of ['x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'x', 'y', 'w', 'h', 'r']) { const v = num(e && e[k]); if (v != null) size = Math.max(size, Math.abs(v)); }
    const defH = Math.max(1, size / 60);
    list.forEach((e, i) => {
      if (!e || typeof e !== 'object') return;
      const layer = layerName(e.layer);
      const base = { layer };
      const c = num(e.color); if (c != null && c >= 1 && c <= 255) base.color = Math.round(c);
      const bad = () => warnings.push(`#${i + 1} (${e.type}) skipped: invalid values`);
      switch (String(e.type || '').toLowerCase()) {
        case 'line': { const v = ['x1', 'y1', 'x2', 'y2'].map((k) => num(e[k])); if (v.some((x) => x == null)) return bad(); out.push({ ...base, type: 'line', x1: v[0], y1: v[1], x2: v[2], y2: v[3] }); break; }
        case 'polyline': case 'pline': case 'polygon': { const p = pts(e.points); if (p.length < 2) return bad(); out.push({ ...base, type: 'pline', pts: p, closed: !!e.closed || e.type === 'polygon' }); break; }
        case 'rect': case 'rectangle': {
          const x = num(e.x), y = num(e.y), w = num(e.w != null ? e.w : e.width), h = num(e.h != null ? e.h : e.height);
          if ([x, y, w, h].some((v) => v == null) || !w || !h) return bad();
          out.push({ ...base, type: 'pline', closed: true, pts: [P(x, y), P(x + w, y), P(x + w, y + h), P(x, y + h)] }); break;
        }
        case 'circle': { const cx = num(e.cx), cy = num(e.cy), r = num(e.r != null ? e.r : (num(e.d) != null ? num(e.d) / 2 : null)); if ([cx, cy, r].some((v) => v == null) || r <= 0) return bad(); out.push({ ...base, type: 'circle', cx, cy, r }); break; }
        case 'arc': { const cx = num(e.cx), cy = num(e.cy), r = num(e.r), s = num(e.start), en = num(e.end); if ([cx, cy, r, s, en].some((v) => v == null) || r <= 0) return bad(); out.push({ ...base, type: 'arc', cx, cy, r, a1: G.rad(s), a2: G.rad(en) }); break; }
        case 'ellipse': { const cx = num(e.cx), cy = num(e.cy), rx = num(e.rx), ry = num(e.ry); if ([cx, cy, rx, ry].some((v) => v == null) || rx <= 0 || ry <= 0) return bad(); out.push({ ...base, type: 'ellipse', cx, cy, ra: rx, rb: ry, rot: G.rad(num(e.rotation) || 0) }); break; }
        case 'text': case 'mtext': {
          const x = num(e.x), y = num(e.y); if (x == null || y == null || e.text == null) return bad();
          const h = num(e.height) || num(e.h) || defH;
          const al = ['left', 'center', 'right'].includes(e.align) ? e.align : 'left';
          const txt = String(e.text).slice(0, 2000);
          if (txt.includes('\n')) out.push({ ...base, type: 'mtext', x, y: y + h, w: 0, h, rot: G.rad(num(e.rotation) || 0), text: txt, align: al });
          else out.push({ ...base, type: 'text', x, y, h, rot: G.rad(num(e.rotation) || 0), text: txt, align: al });
          break;
        }
        case 'dim': case 'dimension': {
          const v = ['x1', 'y1', 'x2', 'y2'].map((k) => num(e[k])); if (v.some((x) => x == null)) return bad();
          const a = P(v[0], v[1]), b = P(v[2], v[3]); if (G.dist(a, b) < 1e-9) return bad();
          const off = num(e.offset) != null ? num(e.offset) : defH * 3;
          const n = G.perp(G.norm(G.sub(b, a))), m = G.mid(a, b);
          const horiz = Math.abs(a.y - b.y) < 1e-9, vert = Math.abs(a.x - b.x) < 1e-9;
          out.push({ ...base, type: 'dim', x1: a.x, y1: a.y, x2: b.x, y2: b.y, ox: m.x + n.x * off, oy: m.y + n.y * off, rot: horiz ? 0 : vert ? Math.PI / 2 : null, dimstyle: W().S.dimStyle });
          break;
        }
        case 'hatch': { const p = pts(e.points); if (p.length < 3) return bad(); const pat = String(e.pattern || 'ANSI31').toUpperCase(); out.push({ ...base, type: 'hatch', pattern: PATTERNS.includes(pat) ? pat : 'ANSI31', scale: num(e.scale) || 1, angle: 0, loops: [p] }); break; }
        default: warnings.push(`#${i + 1}: unknown type "${e.type}" skipped`);
      }
    });
    const layers = (Array.isArray(spec.layers) ? spec.layers : []).map((l) => ({ name: layerName(l && l.name), color: Math.max(1, Math.min(255, Math.round(num(l && l.color) || 7))) }));
    for (const e of out) if (!layers.some((l) => l.name === e.layer)) layers.push({ name: e.layer, color: 7 });
    if (!out.length) throw new Error('The reply contained no usable drawing objects.');
    let bb = null;
    for (const e of out) { const b = Ent.bbox(e); bb = bb ? { x1: Math.min(bb.x1, b.x1), y1: Math.min(bb.y1, b.y1), x2: Math.max(bb.x2, b.x2), y2: Math.max(bb.y2, b.y2) } : b; }
    return { entities: out, layers, title: String(spec.title || 'AI drawing').slice(0, 80), notes: String(spec.notes || ''), warnings, bbox: bb };
  }

  /* ---------- insert with preview ---------- */
  function insert(result) {
    const w = W();
    w.runGen('TEXT2DWG', (function* () {
      const api = w.api;
      const base = P(result.bbox.x1, result.bbox.y1);
      let s = 1, rot = 0;
      const bb = result.bbox, wv = api.viewRect(), bw = bb.x2 - bb.x1, bh = bb.y2 - bb.y1;
      if (!api.allEntities().length || bw > (wv.x2 - wv.x1) * 0.9 || bh > (wv.y2 - wv.y1) * 0.9) {
        api.zoomWindow(P(bb.x1 - bw * 0.15, bb.y1 - bh * 0.15), P(bb.x2 + bw * 0.15, bb.y2 + bh * 0.15));   // make sure the preview fits on screen
      }
      const place = (at) => { const m = [Math.cos(rot) * s, Math.sin(rot) * s, -Math.sin(rot) * s, Math.cos(rot) * s, 0, 0]; m[4] = at.x - (m[0] * base.x + m[2] * base.y); m[5] = at.y - (m[1] * base.x + m[3] * base.y); return result.entities.map((e) => Ent.transform(e, m)); };
      for (;;) {
        api.preview = (c) => place(c);
        const p = yield { type: 'point', prompt: `Insertion point for "${result.title}" (lower-left)`, options: ['Scale', 'Rotate', 'Origin'] };
        if (p && p.option === 'Scale') { const v = yield { type: 'number', prompt: `Scale factor <${s}>`, default: s }; if (typeof v === 'number' && v > 0) s = v; continue; }
        if (p && p.option === 'Rotate') { const v = yield { type: 'angle', prompt: 'Rotation angle <0>', default: 0 }; if (typeof v === 'number') rot = G.rad(v); continue; }
        const at = p && p.option === 'Origin' ? base : p;
        if (!at || typeof at.x !== 'number') return;
        for (const l of result.layers) if (!api.allLayers().some((x) => x.name === l.name)) api.allLayers().push(w.newLayer(l.name, l.color));
        place(at).forEach((e) => api.add(e));
        api.markDirty();
        api.log(`Inserted "${result.title}": ${result.entities.length} objects on ${result.layers.length} layer(s).`);
        return;
      }
    })());
  }

  /* ---------- panel ---------- */
  let panel = null, convo = [], last = null, busy = false;
  const EXAMPLES = [
    'Rectangular steel plate 200 × 120 mm, 10 mm corner radius, four Ø12 holes 15 mm from each edge, centre lines and dimensions',
    'Flange: outside Ø150, bore Ø60, six Ø11 holes on a Ø120 pitch circle, with dimensions',
    'Floor plan of a 2-bedroom apartment, 10 m × 8 m, 200 mm exterior walls, 100 mm interior walls, doors, windows and room names',
    'Front elevation of a simple house 9 m wide: walls, pitched roof, front door and two windows',
  ];
  function build() {
    panel = document.createElement('div');
    panel.id = 'palT2D';
    panel.className = 'palette';
    panel.hidden = true;
    panel.innerHTML = `<div class="pal-head"><span>TEXT TO DRAWING</span><span><button class="pal-close" data-set title="AI provider & model">⚙</button><button class="pal-close" data-x title="Close">×</button></span></div>
      <div class="pal-body t2d">
        <div class="t2d-set" hidden>${AIProviders.settingsHTML()}</div>
        <div class="t2d-model small muted"></div>
        <textarea id="t2dText" rows="4" placeholder="Describe the drawing… e.g. “${esc(EXAMPLES[0])}”"></textarea>
        <div class="t2d-ex small">Examples: ${EXAMPLES.map((x, i) => `<a href="#" data-ex="${i}">${['plate', 'flange', 'floor plan', 'elevation'][i]}</a>`).join(' · ')}</div>
        <div class="t2d-btns"><button class="btn primary" id="t2dGo">Generate</button><button class="btn" id="t2dNew" title="Start over (forget the previous drawing)">New</button></div>
        <div id="t2dOut" class="t2d-out"></div>
      </div>`;
    document.getElementById('viewport').appendChild(panel);
    const $ = (s) => panel.querySelector(s);
    $('[data-x]').onclick = () => { panel.hidden = true; };
    $('[data-set]').onclick = () => { $('.t2d-set').hidden = !$('.t2d-set').hidden; };
    AIProviders.bindSettings($('.t2d-set'), (msg, err) => { status(msg, err); $('.t2d-set').hidden = !err; syncModel(); });
    $('#t2dGo').onclick = () => generate($('#t2dText').value);
    $('#t2dNew').onclick = () => { convo = []; last = null; $('#t2dOut').innerHTML = ''; $('#t2dText').value = ''; $('#t2dText').placeholder = 'Describe the drawing…'; };
    $('#t2dText').addEventListener('keydown', (ev) => { ev.stopPropagation(); if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); generate($('#t2dText').value); } });
    panel.querySelectorAll('[data-ex]').forEach((a) => { a.onclick = (ev) => { ev.preventDefault(); $('#t2dText').value = EXAMPLES[+a.dataset.ex]; }; });
    const head = $('.pal-head');
    head.addEventListener('pointerdown', (ev) => {
      if (ev.target.closest('button')) return;
      const r = panel.getBoundingClientRect(), host = panel.offsetParent.getBoundingClientRect();
      const ox = ev.clientX - r.left, oy = ev.clientY - r.top;
      const mv = (e) => { panel.style.left = (e.clientX - host.left - ox) + 'px'; panel.style.top = Math.max(0, e.clientY - host.top - oy) + 'px'; panel.style.right = 'auto'; };
      const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); };
      addEventListener('pointermove', mv); addEventListener('pointerup', up);
    });
    syncModel();
  }
  const syncModel = () => { if (panel) panel.querySelector('.t2d-model').textContent = 'AI: ' + AIProviders.label(); };
  function status(msg, err) {
    const el = document.createElement('div');
    el.className = 't2d-msg' + (err ? ' err' : '');
    el.innerHTML = msg;
    const out = panel.querySelector('#t2dOut');
    out.appendChild(el); out.scrollTop = out.scrollHeight;
    return el;
  }
  function open() { if (!panel) build(); panel.hidden = false; syncModel(); setTimeout(() => panel.querySelector('#t2dText').focus(), 0); }

  async function runInsert(result) {
    const ex = executeDrawing(result);
    const v = verifyDrawing(result, ex.added);
    const el = document.createElement('div');
    el.className = 't2d-msg';
    el.innerHTML = verifierPanelHTML(v);
    panel.querySelector('#t2dOut').appendChild(el);
    const w = W();
    const undoBtn = el.querySelector('#aiVerifyUndo');
    if (undoBtn) undoBtn.onclick = () => { if (w.undo) w.undo(); el.innerHTML = '<span class="muted">Drawing undone.</span>'; };
    const fixBtn = el.querySelector('#aiVerifyFix');
    if (fixBtn) fixBtn.onclick = async () => {
      const fix = await WebCADAIValidate.validateDrawing('The drawing failed verification: ' + (v.failures || []).join('; ') + ' Return the full corrected JSON.', []);
      if (fix && fix.spec) {
        const ex2 = executeDrawing(fix.spec);
        const v2 = verifyDrawing(fix.spec, ex2.added);
        const el2 = document.createElement('div');
        el2.className = 't2d-msg';
        el2.innerHTML = verifierPanelHTML(v2);
        panel.querySelector('#t2dOut').appendChild(el2);
        const undoBtn2 = el2.querySelector('#aiVerifyUndo');
        if (undoBtn2) undoBtn2.onclick = () => { if (w.undo) w.undo(); el2.innerHTML = '<span class="muted">Drawing undone.</span>'; };
      }
    };
  }

  /* ---------- compact-DSL path: local fast path first, then the model, one repair round ---------- */
  const r2 = (v) => Math.round(v * 100) / 100;
  function selectedSummary(text) {
    if (!/\b(this|these|that|it|selected|selection|them|existing|previous)\b/i.test(text || '')) return null;
    const w = W();
    const ids = (w && w.selection) ? [...w.selection] : [];
    if (!ids.length) return null;
    const all = (w.api && w.api.allEntities) ? w.api.allEntities() : [];
    const sel = ids.map((id) => all.find((e) => e.id === id)).filter(Boolean).slice(0, 60);
    if (!sel.length) return null;
    const brief = (e) => {
      const o = { id: e.id, type: e.type, layer: e.layer };
      for (const k of ['x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'x', 'y', 'h', 'w', 'text', 'kind']) if (e[k] != null) o[k] = typeof e[k] === 'number' ? r2(e[k]) : e[k];
      if (e.a1 != null) { o.startDeg = r2(G.deg(e.a1)); o.endDeg = r2(G.deg(e.a2)); }
      if (e.pts) o.pts = e.pts.slice(0, 40).map((p) => [r2(p.x), r2(p.y)]);
      return o;
    };
    return JSON.stringify(sel.map(brief));
  }

  /* Preview card: assumptions + measured summary. Accept executes (one undo step);
     Edit params rebuilds the DSL locally — no model call. */
  function showPreview(built) {
    const D = window.WebCADT2DDSL;
    const spec = built.spec || {};
    const assumptions = (built.assumptions || spec.assumptions || []).filter((a) => typeof a === 'string' && a.trim());
    const questions = (built.questions || spec.questions || []).filter((q) => typeof q === 'string' && q.trim());
    const summary = (built.measure && built.measure.summary) || [];
    const mismatches = (built.checks && !built.checks.ok) ? built.checks.mismatches : [];
    const el = document.createElement('div');
    el.className = 't2d-msg';
    el.innerHTML = `<b>Preview</b> — ${esc(built.source === 'local' ? 'local fast path (no AI call)' : 'DSL')}
      ${assumptions.length ? `<div><b>Assumptions:</b><ul>${assumptions.map((a) => `<li>${esc(a)}</li>`).join('')}</ul></div>` : ''}
      ${summary.length ? `<div><b>Measured:</b><ul>${summary.map((s) => `<li>${esc(s)}</li>`).join('')}</ul></div>` : ''}
      ${mismatches.length ? `<div class="err"><b>Checks failed:</b><ul>${mismatches.map((m) => `<li>${esc(m)}</li>`).join('')}</ul></div>` : ''}
      ${questions.length ? `<div class="err"><b>Questions:</b><ul>${questions.map((q) => `<li>${esc(q)}</li>`).join('')}</ul></div>` : ''}
      <details><summary class="small muted">DSL</summary><pre class="t2d-dsl">${esc(built.dsl || '')}</pre></details>
      ${questions.length && !spec.entities.length ? '<div class="small muted">Answer the questions and ask again.</div>' : `<div class="t2d-btns"><button class="btn primary" data-acc>Accept</button><button class="btn" data-edit>Edit params</button><button class="btn" data-can>Cancel</button></div>`}
      <div class="t2d-edit" hidden></div><div class="t2d-done small muted"></div>`;
    panel.querySelector('#t2dOut').appendChild(el);
    el.scrollIntoView({ block: 'nearest' });

    const done = el.querySelector('.t2d-done');
    el.querySelector('[data-can]').onclick = () => { el.remove(); };
    const acc = el.querySelector('[data-acc]');
    if (acc) acc.onclick = async () => {
      acc.disabled = true;
      try {
        const res = await D.execute(spec, { layerName: 'AI' });
        last = spec;
        done.innerHTML = `Inserted ${res.added.length} object(s)${res.exact ? ' (exact OCC solid)' : ''}. <button class="btn" data-undo>Undo</button>`;
        done.querySelector('[data-undo]').onclick = () => { const w = W(); if (w.undo) w.undo(); done.textContent = 'Drawing undone.'; };
      } catch (e) {
        done.innerHTML = `<span class="err">Failed: ${esc(e && e.message ? e.message : e)}</span>`;
        acc.disabled = false;
      }
    };
    const editBtn = el.querySelector('[data-edit]');
    if (editBtn) editBtn.onclick = () => {
      const box = el.querySelector('.t2d-edit');
      if (!box.hidden) { box.hidden = true; return; }
      box.hidden = false;
      box.innerHTML = '';
      const lines = String(built.dsl || '').split('\n');
      lines.forEach((line, li) => {
        if (!/^[A-Z]\s/.test(line) || /^(A|Q|U|X)\b/.test(line)) return;
        const row = document.createElement('div');
        row.className = 't2d-paramrow';
        const label = document.createElement('span');
        label.textContent = `L${li + 1} ${line.split('=')[0].replace(/^[A-Z]\s+\S+\s+/, '')}: `;
        row.appendChild(label);
        line.replace(/([\w]+)=([^\s]+)/g, (whole, k, v) => {
          const inp = document.createElement('input');
          inp.className = 't2d-param'; inp.dataset.line = li; inp.dataset.key = k; inp.value = v; inp.size = 8;
          inp.title = `${k}= (line ${li + 1})`;
          row.appendChild(document.createTextNode(`${k}=`)); row.appendChild(inp); row.appendChild(document.createTextNode(' '));
          return whole;
        });
        box.appendChild(row);
      });
      const rebuild = document.createElement('button');
      rebuild.className = 'btn primary'; rebuild.textContent = 'Rebuild';
      rebuild.onclick = () => {
        const next = lines.slice();
        box.querySelectorAll('.t2d-param').forEach((inp) => { next[+inp.dataset.line] = next[+inp.dataset.line].replace(new RegExp(`\\b${inp.dataset.key}=[^\\s]+`), `${inp.dataset.key}=${inp.value}`); });
        const rebuilt = D.build(next.join('\n'));
        if (!rebuilt.ok) { done.innerHTML = `<span class="err">${esc((rebuilt.errors || []).join('; '))}</span>`; return; }
        el.remove();
        showPreview(rebuilt);
      };
      box.appendChild(rebuild);
    };
    return el;
  }

  async function generate(text) {
    text = (text || '').trim();
    if (!text || busy) return;
    if (!panel) build();
    busy = true;
    panel.querySelector('#t2dGo').disabled = true;
    status(`<b>You:</b> ${esc(text)}`);
    const D = window.WebCADT2DDSL;
    try {
      /* 1. zero-token local fast path */
      const local = (window.WebCADT2DLocal && WebCADT2DLocal.tryParse(text)) || null;
      if (local && local.ok) {
        convo = [...convo, { role: 'user', text }, { role: 'assistant', text: local.dsl }].slice(-8);
        showPreview(local);
      } else {
        /* 2. compact DSL from the model (temperature 0, max 300 tokens, prompt caching on) */
        const wait = status(`Generating compact DSL with ${esc(AIProviders.label())}…`);
        const context = selectedSummary(text);
        let res = await WebCADAIValidate.generateDSL(text, convo, { context });
        if (!res.ok) throw new Error((res.errors || []).join('; ') || 'No valid DSL in the reply.');
        let built = res;
        /* 3. one repair round only, only when X checks fail */
        if (built.hasX && built.checks && !built.checks.ok && built.checks.mismatches.length) {
          const fixed = await WebCADAIValidate.repairDSL(built.dsl, built.checks.mismatches, {});
          if (fixed && fixed.ok) built = fixed;
        }
        wait.remove();
        convo = [...convo, { role: 'user', text }, { role: 'assistant', text: built.dsl }].slice(-8);
        showPreview(built);
      }
      panel.querySelector('#t2dText').value = '';
      panel.querySelector('#t2dText').placeholder = 'Describe a change (e.g. “make the holes Ø14 and add a chamfer”), or click New to start over';
    } catch (e) {
      status('Failed: ' + esc(e && e.message ? e.message : e), true);
    }
    panel.querySelector('#t2dGo').disabled = false;
    busy = false;
  }

  Commands.defs.TEXT2DWG = [function* () { setTimeout(open, 0); }, 'Text to Drawing: describe a drawing and AI draws it (any AI provider)'];
  Object.assign(Commands.aliases, { T2D: 'TEXT2DWG', AIDRAW: 'TEXT2DWG', TEXTTODRAWING: 'TEXT2DWG' });
  window.WebCADText2Dwg = { open, generate, convert, insert, SYSTEM };
})();
