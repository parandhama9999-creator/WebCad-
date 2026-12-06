// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
/* WebCAD — Automation: command scripts (.scr style), JavaScript with a `cad` API, and an action recorder. */
'use strict';

(() => {
  const W = () => window.WebCAD;
  const P = (x, y) => ({ x, y });
  const Auto = window.WebCADAuto = { recording: false, recorded: [] };

  /* ---------------- command scripts ----------------
     One input per line, exactly as you would type it at the command line.
     An empty line is Enter. Lines starting with ';' are comments. */
  function runScript(text, opts = {}) {
    const w = W();
    const lines = String(text).replace(/\r/g, '').split('\n');
    if (w.busy) w.cancelCommand();
    let n = 0;
    for (const raw of lines) {
      const line = raw.replace(/\s+$/, '');
      if (/^\s*;/.test(line)) continue;
      w.submit(line);
      n++;
    }
    // Finish any command still waiting for input. Some commands need several Enters
    // (nested prompts), so press adaptively and stop once the prompt stops changing.
    let lastPrompt = w.prompt, stalled = 0;
    let attempts = 0;
    for (let i = 0; i < 50 && w.busy; i++) {
      attempts++;
      w.submit('');
      const next = w.prompt;
      if (next === lastPrompt) {
        if (++stalled >= 3) break;
      } else {
        stalled = 0;
        lastPrompt = next;
      }
    }
    if (w.busy) {
      w.cancelCommand();
      w.log(`Automation: script did not finish — command still busy after ${attempts} attempt(s). Last prompt: "${lastPrompt}". Command cancelled.`, 'err');
    }
    if (!opts.quiet) w.log(`Script finished (${n} input line(s)).`, 'muted');
    return n;
  }

  /* ---------------- JavaScript automation API ---------------- */
  function makeCad() {
    const w = W(), api = w.api;
    const add = (e) => api.add(e).id;
    const ents = () => api.allEntities();
    const byIds = (ids) => new Set([].concat(ids));
    const out = [];
    const cad = {
      /* drawing */
      line: (x1, y1, x2, y2) => add({ type: 'line', x1, y1, x2, y2 }),
      circle: (cx, cy, r) => add({ type: 'circle', cx, cy, r }),
      arc: (cx, cy, r, startDeg, endDeg) => add({ type: 'arc', cx, cy, r, a1: G.rad(startDeg), a2: G.rad(endDeg) }),
      rect: (x1, y1, x2, y2) => add({ type: 'pline', closed: true, pts: [P(x1, y1), P(x2, y1), P(x2, y2), P(x1, y2)] }),
      pline: (pts, closed = false, bulges = null) => {
        const raw = (pts || []).map((p) => (Array.isArray(p) ? P(p[0], p[1]) : P(p.x, p.y)));
        let list = raw, bl = bulges, cl = !!closed;
        if (list.length > 1) {
          const a = list[0], b = list[list.length - 1];
          if (Math.hypot(a.x - b.x, a.y - b.y) < 1e-9) { cl = true; list = list.slice(0, -1); if (bl) bl = bl.slice(0, -1); }
        }
        const e = { type: 'pline', closed: cl, pts: list };
        if (bl && bl.some((b) => Math.abs(b || 0) > 1e-12)) e.bulges = bl;
        return add(e);
      },
      polygon: (cx, cy, r, sides = 6, startDeg = 90) => add({ type: 'pline', closed: true, pts: Array.from({ length: sides }, (_, i) => G.polar(P(cx, cy), G.rad(startDeg) + i * G.TAU / sides, r)) }),
      text: (x, y, h, s, rotDeg = 0) => add({ type: 'text', x, y, h, rot: G.rad(rotDeg), text: String(s), align: 'left', style: api.S.textStyle }),
      mtext: (x, y, width, h, s) => add({ type: 'mtext', x, y, w: width, h, rot: 0, text: String(s), align: 'left', style: api.S.textStyle }),
      dim: (x1, y1, x2, y2, ox, oy) => add({ type: 'dim', x1, y1, x2, y2, ox, oy, rot: Math.abs(y2 - y1) < 1e-9 ? 0 : Math.abs(x2 - x1) < 1e-9 ? Math.PI / 2 : null, dimstyle: api.S.dimStyle }),
      hatch: (loopPts, pattern = 'ANSI31', scale = 1) => add({ type: 'hatch', pattern, scale, angle: 0, loops: [loopPts.map((p) => (Array.isArray(p) ? P(p[0], p[1]) : P(p.x, p.y)))] }),
      insert: (name, x, y, scale = 1, rotDeg = 0, attribs) => add({ type: 'insert', name, x, y, sx: scale, sy: scale, rot: G.rad(rotDeg), ...(attribs ? { attribs } : {}) }),
      add: (entity) => add({ ...entity }),
      part: (type, params, x = 0, y = 0, rotDeg = 0, opts = {}) => window.FastLib.scriptPart(api, type, params, x, y, rotDeg, opts),
      part3d: (type, params, x = 0, y = 0, rotDeg = 0) => window.FastLib.script3D(api, type, params, x, y, rotDeg),
      box: (x0, y0, z0, x1, y1, z1) => add(Solid3D.solidEnt(CSG3.box(x0, y0, z0, x1, y1, z1), 'Box')),
      cylinder: (cx, cy, z0, r, h) => add(Solid3D.solidEnt(CSG3.cylinder(cx, cy, z0, r, h, 64), 'Cylinder', { cen: [[cx, cy, z0], [cx, cy, z0 + h]] })),
      sphere: (cx, cy, cz, r) => add(Solid3D.solidEnt(CSG3.sphere(cx, cy, cz, r), 'Sphere')),
      extrude: (pts, h, z0 = 0) => add(Solid3D.solidEnt(CSG3.extrude(pts.map((q) => (Array.isArray(q) ? q : [q.x, q.y])), z0, h), 'Extrusion')),
      revolve: (pts, ax, ay, ux, uy, deg = 360) => add(Solid3D.solidEnt(CSG3.revolve(pts.map((q) => (Array.isArray(q) ? q : [q.x, q.y])), [ax, ay], [ux, uy], deg * Math.PI / 180, 64), 'Revolve')),
      boolean: (op, idA, idB) => {
        const asId = (v) => (Array.isArray(v) ? v[0] : v);
        const aId = asId(idA), bId = asId(idB);
        const find = (id) => api.allEntities().find((e) => e.id === id);
        const aEnt = find(aId), bEnt = find(bId);
        if (!aEnt || !bEnt) {
          const missing = !aEnt ? `first (id ${aId})` : `second (id ${bId})`;
          throw new Error(`cad.boolean(${op}): the ${missing} entity was not found. Pass the ids returned by cad.box(), cad.cylinder(), cad.sphere(), cad.extrude() or cad.revolve().`);
        }
        const a = Ent.clone(aEnt), b = Ent.clone(bEnt);
        const r = CSG3.boolean(op, Solid3D.world(a), Solid3D.world(b));
        api.remove(aId); api.remove(bId);
        return add({ ...Solid3D.solidEnt(r, 'Solid'), layer: a.layer });
      },
      view: (name, style) => { if (style) View3D.setStyle(style); if (name) View3D.setView(name, { fit: true }); },
      /* layers */
      layer: (name, color) => {
        const L = api.allLayers();
        if (!L.some((l) => l.name === name)) L.push(w.newLayer(name, color || 7));
        else if (color != null) api.layer(name).color = color;
        api.setCurrentLayer(name);
        return name;
      },
      /* query & modify */
      entities: (filter) => ents().filter((e) => !filter || filter(e)).map((e) => JSON.parse(JSON.stringify(e))),
      count: (filter) => ents().filter((e) => !filter || filter(e)).length,
      erase: (ids) => { byIds(ids).forEach((id) => api.remove(id)); },
      move: (ids, dx, dy) => { byIds(ids).forEach((id) => api.replace(id, Ent.transform(api.get(id), G.mTranslate(dx, dy)))); },
      copy: (ids, dx, dy) => [...byIds(ids)].map((id) => { const t = Ent.transform(api.get(id), G.mTranslate(dx, dy)); delete t.id; return add(t); }),
      rotate: (ids, cx, cy, deg) => { byIds(ids).forEach((id) => api.replace(id, Ent.transform(api.get(id), G.mRotate(P(cx, cy), G.rad(deg))))); },
      scale: (ids, cx, cy, f) => { byIds(ids).forEach((id) => api.replace(id, Ent.transform(api.get(id), G.mScale(P(cx, cy), f)))); },
      set: (ids, props) => { byIds(ids).forEach((id) => api.replace(id, { ...api.get(id), ...props })); },
      select: (ids) => api.setSelection([...byIds(ids)]),
      /* commands, view, output */
      cmd: (...inputs) => { inputs.forEach((x) => w.submit(String(x))); },
      script: (text) => runScript(text, { quiet: true }),
      zoom: () => w.zoomExtents(),
      log: (...m) => { const s = m.map((x) => (typeof x === 'object' ? JSON.stringify(x) : String(x))).join(' '); out.push(s); w.log(s); },
      rad: G.rad, deg: G.deg,
    };
    return { cad, out };
  }
  function runJS(code) {
    const w = W();
    const { cad } = makeCad();
    let err = null;
    w.recordChange(() => {
      try {
        // eslint-disable-next-line no-new-func
        new Function('cad', 'G', '"use strict";\n' + code)(cad, G);
      } catch (e) { err = e; }
    });
    if (err) { w.log('Script error: ' + err.message, 'err'); return false; }
    w.log('JavaScript finished.', 'muted');
    return true;
  }

  /* ---------------- recorder ---------------- */
  function startRecording() {
    Auto.recording = true; Auto.recorded = [];
    W().log('Action recorder ON — everything you type, click or pick is recorded. Run ACTSTOP (or click Stop) to finish.', 'echo');
    syncPanel();
  }
  function stopRecording() {
    if (!Auto.recording) return '';
    Auto.recording = false;
    const lines = Auto.recorded.filter((t, i, arr) => !(t === '' && arr[i - 1] === '' && arr[i - 2] === ''));
    while (lines.length && /^(ACTSTOP|ACTRECORD)$/i.test(lines[lines.length - 1])) lines.pop();
    const text = '; recorded ' + new Date().toLocaleString() + '\n' + lines.filter((l) => !/^(ACTSTOP|ACTRECORD)$/i.test(l)).join('\n');
    W().log(`Recorded ${lines.length} input(s). The script is in the Automation editor.`, 'echo');
    openPanel(text, 'script');
    syncPanel();
    return text;
  }

  /* ---------------- Automation palette ---------------- */
  const EXAMPLES = {
    script: `; Command script: one input per line, as typed at the command line.\n; An empty line = Enter.  Coordinates: x,y  @dx,dy  @dist<angle\nLA\nRECTANG\n0,0\n@200,120\nCIRCLE\n50,60\n20\nCIRCLE\n150,60\n20\nDIMLINEAR\n0,0\n200,0\n100,-20\nZE`,
    js: `// JavaScript with the cad API. Everything runs as one Undo step.\n// cad.line/circle/arc/rect/pline/polygon/text/mtext/dim/hatch/insert/add\n// cad.layer(name, color)  cad.entities(filter)  cad.count(filter)\n// cad.move/copy/rotate/scale/erase/set(ids, ...)  cad.cmd('LINE','0,0','10,0','')\ncad.layer('HOLES', 1);\nconst pitch = 25;\nfor (let row = 0; row < 4; row++)\n  for (let col = 0; col < 6; col++)\n    cad.circle(20 + col * pitch, 20 + row * pitch, 5);\ncad.layer('0');\ncad.rect(0, 0, 40 + 5 * pitch, 40 + 3 * pitch);\ncad.log('Holes:', cad.count(e => e.type === 'circle'));\ncad.zoom();`,
  };
  let panel = null;
  function buildPanel() {
    panel = document.createElement('div');
    panel.id = 'palAuto';
    panel.className = 'palette';
    panel.hidden = true;
    panel.innerHTML = `<div class="pal-head"><span>AUTOMATION</span><button class="pal-close" title="Close">×</button></div>
      <div class="pal-body auto">
        <div class="auto-bar">
          <select id="autoMode"><option value="script">Command script</option><option value="js">JavaScript</option></select>
          <button class="btn primary" id="autoRun" title="Run (Ctrl+Enter)">▶ Run</button>
          <button class="btn" id="autoRec" title="Record your actions as a script">● Record</button>
          <button class="btn" id="autoLoad">Open…</button><button class="btn" id="autoSave">Save…</button>
          <button class="btn" id="autoEx">Example</button>
        </div>
        <textarea id="autoCode" spellcheck="false"></textarea>
        <div class="muted small" id="autoHelp"></div>
      </div>`;
    document.getElementById('viewport').appendChild(panel);
    const $ = (s) => panel.querySelector(s);
    $('.pal-close').onclick = () => { panel.hidden = true; };
    $('#autoRun').onclick = () => run();
    $('#autoEx').onclick = () => { $('#autoCode').value = EXAMPLES[$('#autoMode').value]; };
    $('#autoMode').onchange = () => syncPanel();
    $('#autoRec').onclick = () => (Auto.recording ? stopRecording() : startRecording());
    $('#autoSave').onclick = () => { const js = $('#autoMode').value === 'js'; IO.download(js ? 'webcad-script.js' : 'webcad-script.scr', $('#autoCode').value, 'text/plain'); };
    $('#autoLoad').onclick = () => pickText('.scr,.js,.txt', (name, text) => { $('#autoMode').value = /\.js$/i.test(name) ? 'js' : 'script'; $('#autoCode').value = text; syncPanel(); });
    $('#autoCode').addEventListener('keydown', (ev) => { ev.stopPropagation(); if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); run(); } if (ev.key === 'Tab') { ev.preventDefault(); document.execCommand('insertText', false, '  '); } });
    // drag the palette by its header like the others
    const head = $('.pal-head');
    head.addEventListener('pointerdown', (ev) => {
      if (ev.target.closest('button')) return;
      const r = panel.getBoundingClientRect(), host = panel.offsetParent.getBoundingClientRect();
      const ox = ev.clientX - r.left, oy = ev.clientY - r.top;
      const mv = (e) => { panel.style.left = (e.clientX - host.left - ox) + 'px'; panel.style.top = Math.max(0, e.clientY - host.top - oy) + 'px'; panel.style.right = 'auto'; };
      const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); };
      addEventListener('pointermove', mv); addEventListener('pointerup', up);
    });
  }
  function syncPanel() {
    if (!panel) return;
    const js = panel.querySelector('#autoMode').value === 'js';
    panel.querySelector('#autoRec').textContent = Auto.recording ? '■ Stop' : '● Record';
    panel.querySelector('#autoRec').classList.toggle('rec', Auto.recording);
    panel.querySelector('#autoHelp').textContent = js
      ? 'JavaScript runs inside WebCAD with the cad API (see Example). The whole script is one Undo step.'
      : 'One input per line, exactly as typed at the command line. Empty line = Enter, ; = comment. Pick objects by typing a point on them; W x1,y1 x2,y2 / C … select by window / crossing.';
  }
  function openPanel(code, mode) {
    if (!panel) buildPanel();
    if (mode) panel.querySelector('#autoMode').value = mode;
    if (code != null) panel.querySelector('#autoCode').value = code;
    else if (!panel.querySelector('#autoCode').value) panel.querySelector('#autoCode').value = EXAMPLES[panel.querySelector('#autoMode').value];
    panel.hidden = false;
    syncPanel();
  }
  function run() {
    const mode = panel.querySelector('#autoMode').value, code = panel.querySelector('#autoCode').value;
    if (mode === 'js') runJS(code); else runScript(code);
  }
  function pickText(accept, cb) {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = accept;
    inp.onchange = () => { const f = inp.files[0]; if (!f) return; const rd = new FileReader(); rd.onload = () => cb(f.name, String(rd.result)); rd.readAsText(f); };
    inp.click();
  }

  /* ---------------- commands ---------------- */
  const IMM = {
    AUTOMATION: () => openPanel(), ACTRECORD: () => startRecording(), ACTSTOP: () => stopRecording(),
    SCRIPT: () => pickText('.scr,.txt', (name, text) => { W().log(`Running script ${name}…`, 'muted'); runScript(text); }),
    JSRUN: () => pickText('.js', (name, text) => { W().log(`Running ${name}…`, 'muted'); runJS(text); }),
  };
  // hook into the command line: unknown-command path is avoided by registering tiny generators
  for (const [name, fn] of Object.entries(IMM)) {
    Commands.defs[name] = [function* () { setTimeout(fn, 0); }, {
      AUTOMATION: 'Open the Automation editor (command scripts and JavaScript)', ACTRECORD: 'Start the action recorder', ACTSTOP: 'Stop recording and show the script',
      SCRIPT: 'Run a command script file (.scr)', JSRUN: 'Run a JavaScript automation file (.js)',
    }[name]];
  }
  /* scriptable layer commands (no dialog needed) */
  Commands.defs.LAYERNEW = [function* (api) {
    const n = yield { type: 'string', prompt: 'New layer name' };
    const name = (n || '').trim();
    if (!name) return;
    const c = yield { type: 'number', prompt: 'Colour number (ACI 1-255) <7>', default: 7 };
    const L = api.allLayers();
    if (!L.some((l) => l.name === name)) L.push(W().newLayer(name, Math.max(1, Math.min(255, Math.round(+c || 7)))));
    api.setCurrentLayer(name); api.markDirty();
    api.log(`Layer "${name}" is current.`);
  }, 'Create a layer and make it current (scriptable)'];
  Commands.defs.CLAYER = [function* (api) {
    const n = yield { type: 'string', prompt: 'Make which layer current' };
    const name = (n || '').trim();
    if (!api.allLayers().some((l) => l.name === name)) { api.log(`Layer "${name}" does not exist.`); return; }
    api.setCurrentLayer(name); api.markDirty(); api.log(`Layer "${name}" is current.`);
  }, 'Set the current layer by name (scriptable)'];
  Object.assign(Commands.aliases, { SCR: 'SCRIPT', AUTO: 'AUTOMATION', ARE: 'ACTRECORD', AST: 'ACTSTOP' });

  window.WebCADAutomation = { runScript, runJS, startRecording, stopRecording, openPanel, makeCad };
})();
