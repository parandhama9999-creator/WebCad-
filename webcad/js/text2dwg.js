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

  async function generate(text) {
    text = (text || '').trim();
    if (!text || busy) return;
    if (!panel) build();
    busy = true;
    panel.querySelector('#t2dGo').disabled = true;
    status(`<b>You:</b> ${esc(text)}`);
    const wait = status(`Generating with ${esc(AIProviders.label())} via the precise pipeline: WebCADAIValidate.validateDrawing → convert → execute → verify…`);
    const messages = [...convo, { role: 'user', text: last ? `Change the previous drawing: ${text}` : text }];
    try {
      const res = await WebCADAIValidate.validateDrawing(text, convo);
      const spec = res && res.spec;
      if (!spec || typeof spec !== 'object') throw new Error((res && res.errors && res.errors.join('; ')) || 'No drawing in the reply.');
      const hasQuestions = Array.isArray(spec.questions) && spec.questions.some((q) => typeof q === 'string' && q.trim());
      const hasEntities = Array.isArray(spec.entities) && spec.entities.length > 0;
      if (!hasQuestions && !hasEntities) throw new Error('The reply contained no usable drawing objects.');
      convo = [...messages, { role: 'assistant', text: JSON.stringify(spec) }].slice(-8);
      if (hasEntities) last = spec;
      wait.remove();
      const card = status(proposalCardHTML(spec));
      const insBtn = card.querySelector('[data-ins]');
      if (insBtn) insBtn.onclick = () => runInsert(spec);
      const againBtn = card.querySelector('[data-again]');
      if (againBtn) againBtn.onclick = () => { convo = convo.slice(0, -2); last = convo.length ? last : null; generate(text); };
      panel.querySelector('#t2dText').value = '';
      panel.querySelector('#t2dText').placeholder = hasQuestions
        ? 'Answer the questions above, or click New to start over'
        : 'Describe a change (e.g. “make the holes Ø14 and add a chamfer”), or click New to start over';
    } catch (e) {
      wait.remove();
      status('Failed: ' + esc(e && e.message ? e.message : e), true);
    }
    panel.querySelector('#t2dGo').disabled = false;
    busy = false;
  }

  Commands.defs.TEXT2DWG = [function* () { setTimeout(open, 0); }, 'Text to Drawing: describe a drawing and AI draws it (any AI provider)'];
  Object.assign(Commands.aliases, { T2D: 'TEXT2DWG', AIDRAW: 'TEXT2DWG', TEXTTODRAWING: 'TEXT2DWG' });
  window.WebCADText2Dwg = { open, generate, convert, insert, SYSTEM };
})();
