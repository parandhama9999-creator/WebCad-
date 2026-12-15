// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Cadora — AI Assistant and Markup Import / Markup Assist, for any AI provider (see ai_providers.js).
 * Anthropic Claude uses native tool calls; other providers use a JSON plan ({reply, description, commands}).
 * Drawing changes always wait for the user's approval. */
'use strict';

(() => {
  const W = () => window.WebCAD;
  const P = (x, y) => ({ x, y });
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const SYSTEM = `You are the AI assistant inside Cadora, a professional 2D CAD program. Drawing units are millimetres unless the user says otherwise.

You can:
- answer questions about drafting and about how to do things in WebCAD;
- inspect the current drawing with get_drawing_info (do this before editing or answering questions about the drawing);
- change the drawing by proposing Cadora command-line input with run_commands. The user sees the commands and approves them before they run.

Cadora command language (one entry per input line, exactly as typed at the command line; an empty string "" is Enter):
- Commands and aliases: LINE/L, PLINE/PL, RECTANG/REC, CIRCLE/C, ARC/A, POLYGON/POL, ELLIPSE/EL, SPLINE/SPL, HATCH/H, TEXT/DT (single line: point, height, angle, text), MTEXT/T (corner, opposite corner, then the text in one entry; use \\P for new lines), DIMLINEAR/DLI, DIMALIGNED/DAL, DIMRADIUS/DRA, DIMDIAMETER/DDI, DIMANGULAR/DAN, LEADER/LE, TABLE/TB, MOVE/M, COPY/CO, ROTATE/RO, SCALE/SC, MIRROR/MI, OFFSET/O, TRIM/TR, EXTEND/EX, FILLET/F, CHAMFER/CHA, ARRAY/AR, ARRAYPOLAR, ERASE/E, EXPLODE/X, BLOCK/B, INSERT/I, LAYERNEW (name, ACI colour number; creates the layer and makes it current), CLAYER (name; makes an existing layer current), REVCLOUD/RC, COUNT, BCONVERT (convert repeated geometry to blocks), XLINE/XL (point, through point; or H/V then point), RAY, MLINE/ML (S scale, J Top/Zero/Bottom, then points; for walls), WIPEOUT (points), GRADIENT (C colours, internal point), REGION, UCS (origin, X-axis point; W = world).
- Point input: x,y absolute; @dx,dy relative; @dist<angle polar; a plain number is a distance toward the cursor (avoid it in scripts).
- Prompts that ask to select objects or pick an object accept a point on the object ("x,y"), "W x1,y1 x2,y2" (window), "C x1,y1 x2,y2" (crossing) or "ALL"; finish a selection with "".
- Options are typed by name, e.g. CIRCLE then "2P".
- Closed profiles with rounded ends (slot, stadium, rounded rectangle, cap): draw them as ONE polyline. Type PLINE, the first point, the straight corners, "A" before each arc segment (give the arc end point), "L" to return to line segments, and "C" at the end to close. Never draw the arcs of one profile as separate ARC entities.
- Finish open-ended commands (LINE, PLINE, COPY, OFFSET…) with "".
Examples: ["REC","0,0","@200,100"]   ["C","50,50","10"]   ["L","0,0","100,0","100,50",""]   ["O","5","10,0","10,-5",""]   ["DLI","0,0","200,0","100,-15"]

Keep proposals small and correct; explain briefly what they do. Never invent objects that get_drawing_info did not report. If a request is ambiguous, ask a short question instead of guessing.`;

  const TOOLS = [
    {
      name: 'get_drawing_info',
      description: 'Returns a summary of the current drawing: layers, styles, blocks, extents, object counts, the current selection and a sample of objects with their geometry.',
      input_schema: { type: 'object', properties: {}, additionalProperties: false, required: [] },
      strict: true,
    },
    {
      name: 'run_commands',
      description: 'Proposes Cadora command-line input to change the drawing. The user approves before it runs. Returns the command-line output and how the drawing changed.',
      input_schema: {
        type: 'object',
        properties: {
          description: { type: 'string', description: 'One sentence describing what the commands do.' },
          commands: { type: 'array', items: { type: 'string' }, description: 'Command-line inputs, one per entry. "" is Enter.' },
        },
        additionalProperties: false,
        required: ['description', 'commands'],
      },
      strict: true,
    },
  ];
  const MARKUP_TOOL = {
    name: 'report_markups',
    description: 'Reports every hand-written or drawn markup found on the marked-up drawing image.',
    input_schema: {
      type: 'object',
      properties: {
        summary: { type: 'string' },
        items: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              type: { type: 'string', enum: ['note', 'cloud', 'dimension_change', 'delete', 'add', 'question'] },
              text: { type: 'string', description: 'The markup text, transcribed, or a short description of a sketch.' },
              x: { type: 'number', description: 'Left edge of the markup region, 0..1 from the left of the image.' },
              y: { type: 'number', description: 'Top edge of the markup region, 0..1 from the top of the image.' },
              w: { type: 'number', description: 'Width of the region, 0..1.' },
              h: { type: 'number', description: 'Height of the region, 0..1.' },
            },
            additionalProperties: false,
            required: ['type', 'text', 'x', 'y', 'w', 'h'],
          },
        },
      },
      additionalProperties: false,
      required: ['summary', 'items'],
    },
    strict: true,
  };

  /* ---------------- transport ---------------- */
  const cfg = () => AIProviders.config();
  const isClaude = () => cfg().provider === 'anthropic';
  /* Long chats used to be re-sent in full on every turn, with every old drawing dump.
     Only the last KEEP_TURNS user messages (and what follows them) are sent; older tool results are dropped. */
  const KEEP_TURNS = 4;
  function compactHistory(list) {
    const starts = [];
    list.forEach((m, i) => { if (m.role === 'user' && typeof m.content === 'string') starts.push(i); });
    const from = starts.length > KEEP_TURNS ? starts[starts.length - KEEP_TURNS] : 0;
    return list.slice(from);
  }
  async function request(messages, tools, system = SYSTEM) {
    const c = cfg();
    /* prompt caching: the system prompt and tool list are the same on every turn, so mark them reusable */
    const sys = [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }];
    const tl = tools.map((t, i) => (i === tools.length - 1 ? { ...t, cache_control: { type: 'ephemeral' } } : t));
    const body = { model: c.model, max_tokens: 16000, system: sys, tools: tl, messages: compactHistory(messages) };
    if (/^claude-(opus-5|fable-5|sonnet-5-5)/.test(c.model)) body.fallbacks = 'default';
    return AIProviders.transport('anthropic', c.url, body);
  }
  /* JSON-plan mode for providers without Anthropic-style tools */
  const PLAN = `\n\nReply with ONE JSON object only: {"reply": "your answer or explanation for the user", "description": "one-line summary of the drawing change, or empty", "commands": ["command-line inputs to run, or an empty array"]}.\nThe current drawing (layers, objects, selection) is given with each user message as DRAWING_INFO. The user approves commands before they run; the results come back in the next message.`;
  let plain = [];
  /* ---------------- drawing summary for the model ---------------- */
  function drawingInfo() {
    const w = W(), d = w.doc, api = w.api;
    const list = api.allEntities();
    const counts = {};
    list.forEach((e) => { const k = e.type + (e.kind ? ':' + e.kind : ''); counts[k] = (counts[k] || 0) + 1; });
    const ex = w.extents && w.extents();
    const r2 = (v) => Math.round(v * 100) / 100;
    const brief = (e) => {
      const o = { id: e.id, type: e.type, layer: e.layer };
      for (const k of ['x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'x', 'y', 'h', 'w', 'text', 'name', 'closed', 'kind']) if (e[k] != null) o[k] = typeof e[k] === 'number' ? r2(e[k]) : e[k];
      if (e.a1 != null) { o.startDeg = r2(G.deg(e.a1)); o.endDeg = r2(G.deg(e.a2)); }
      if (e.pts) o.pts = e.pts.slice(0, 12).map((p) => [r2(p.x), r2(p.y)]);
      if (e.attribs) o.attribs = e.attribs;
      if (e.type === 'dim') o.value = r2(Ent.dimValue(e));
      return o;
    };
    const sel = [...w.selection].map((id) => list.find((e) => e.id === id)).filter(Boolean);
    return {
      units: 'mm', file: w.fileName, currentLayer: d.currentLayer,
      layers: d.layers.map((l) => ({ name: l.name, color: l.color, on: l.visible !== false, locked: !!l.locked, linetype: l.lt })),
      textStyles: Object.keys(d.textStyles || {}), dimStyles: Object.keys(d.dimStyles || {}), blocks: Object.keys(d.blocks || {}),
      extents: ex ? { x1: r2(ex.x1), y1: r2(ex.y1), x2: r2(ex.x2), y2: r2(ex.y2) } : null,
      objectCount: list.length, countsByType: counts,
      selection: sel.slice(0, 60).map(brief),
      objects: list.slice(0, 80).map(brief),
      note: list.length > 80 ? `Only the first 80 of ${list.length} objects are listed. Ask for a specific layer or selection if needed.` : undefined,
    };
  }

  /* ---------------- chat panel ---------------- */
  let panel = null, history = [], busy = false, pendingApproval = null;
  /* closing the panel (or starting a new chat) must never leave an approval, and the busy flag, pending forever */
  function settlePending(reason) {
    const f = pendingApproval; pendingApproval = null;
    if (f) f(reason);
  }
  function closePanel() {
    if (panel) panel.hidden = true;
    settlePending('The user chose not to run these commands (the AI panel was closed).');
  }
  function buildPanel() {
    panel = document.createElement('div');
    panel.id = 'palAI';
    panel.className = 'palette';
    panel.hidden = true;
    panel.innerHTML = `<div class="pal-head"><span>AI ASSISTANT</span><span><button class="pal-close ai-gear" title="AI provider, model and API key">⚙</button><button class="pal-close" data-x title="Close">×</button></span></div>
      <div class="pal-body ai">
        <div class="ai-key" hidden>${AIProviders.settingsHTML()}</div>
        <div id="aiLog" class="ai-log"><div class="ai-msg sys">Ask me to draw, modify or explain. Examples:<br>• “Draw a 200×120 plate with 4 Ø12 holes 15 mm from the corners”<br>• “Put every circle on a new layer HOLES”<br>• “How do I make a dimension style with oblique ticks?”</div></div>
        <div class="ai-input"><textarea id="aiText" rows="2" placeholder="Ask the AI assistant…  (Enter to send, Shift+Enter for a new line)"></textarea><button class="btn primary" id="aiSend">Send</button></div>
        <div class="small muted"><span class="ai-model"></span> · drawing changes always wait for your approval · <a href="#" id="aiClear">new chat</a></div>
      </div>`;
    document.getElementById('viewport').appendChild(panel);
    const $ = (s) => panel.querySelector(s);
    $('[data-x]').onclick = () => closePanel();
    $('.ai-gear').onclick = () => { $('.ai-key').hidden = !$('.ai-key').hidden; };
    AIProviders.bindSettings($('.ai-key'), (msg, err) => { note(msg, err); if (!err) $('.ai-key').hidden = true; syncModel(); });
    $('#aiSend').onclick = () => ask($('#aiText').value);
    $('#aiText').addEventListener('keydown', (ev) => { ev.stopPropagation(); if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); ask($('#aiText').value); } });
    $('#aiClear').onclick = (ev) => {
      ev.preventDefault();
      settlePending('The user chose not to run these commands (a new chat was started).');
      history = []; plain = []; $('#aiLog').innerHTML = ''; note('New conversation.');
    };
  }
  const syncModel = () => { if (panel) panel.querySelector('.ai-model').textContent = 'AI: ' + AIProviders.label(); };
  function openPanel() { if (!panel) buildPanel(); panel.hidden = false; syncModel(); setTimeout(() => panel.querySelector('#aiText').focus(), 0); }
  function addMsg(cls, html) {
    const el = document.createElement('div');
    el.className = 'ai-msg ' + cls;
    el.innerHTML = html;
    const log = panel.querySelector('#aiLog');
    log.appendChild(el); log.scrollTop = log.scrollHeight;
    return el;
  }
  const note = (t, err) => addMsg(err ? 'err' : 'sys', esc(t));
  const fmtText = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\n/g, '<br>');

  /* Check the AI settings before sending; if anything is missing, open them instead of failing with a raw error. */
  async function ensureConfigured() {
    const c = cfg();
    const pl = AIProviders.PROVIDERS[c.provider];
    const okKey = await AIProviders.hasKey(c.provider);
    if (c.url && c.model && okKey) return true;
    if (panel) panel.querySelector('.ai-key').hidden = false;
    const why = !c.model ? 'no model is set' : !c.url ? 'no server address is set' : `no API key is saved for ${pl.label}`;
    note(`AI is not connected — ${why}. Pick a provider and model below, paste a key${pl.key ? ` (from ${pl.hint})` : ''} and press Save.`, true);
    return false;
  }

  async function ask(text) {
    text = (text || '').trim();
    if (!text || busy) return;
    if (!panel) buildPanel();
    busy = true;                     /* set before the await: two quick sends must not start two conversations */
    panel.querySelector('#aiText').value = '';
    addMsg('user', esc(text));
    try {
      if (!(await ensureConfigured())) return;
      if (isClaude()) { history.push({ role: 'user', content: text }); await converse(); } else await conversePlain(text);
    } finally {
      busy = false;
    }
  }

  async function converse() {
    busy = true;
    const thinking = addMsg('sys', 'Thinking…');
    try {
      for (let turn = 0; turn < 12; turn++) {
        const res = await request(history, TOOLS);
        history.push({ role: 'assistant', content: res.content });     // pass back unchanged (keeps thinking blocks valid)
        thinking.remove();
        for (const b of res.content) if (b.type === 'text' && b.text.trim()) addMsg('bot', fmtText(b.text));
        if (res.stop_reason === 'refusal') { note('The model declined this request.', true); break; }
        if (res.stop_reason === 'max_tokens') { note('The answer was cut off (too long).', true); break; }
        const uses = res.content.filter((b) => b.type === 'tool_use');
        if (res.stop_reason !== 'tool_use' || !uses.length) break;
        const results = [];
        for (const u of uses) results.push(await handleTool(u));
        history.push({ role: 'user', content: results });             // all results in one message
        panel.querySelector('#aiLog').appendChild(thinking);
      }
    } catch (e) {
      thinking.remove();
      note('AI request failed: ' + (e && e.message ? e.message : e), true);
    }
    busy = false;
  }

  /* Providers without native tools: only the newest user message carries the drawing summary, and the
     chat sent is the last KEEP_TURNS questions. Older summaries are removed from the stored chat too. */
  const DRAW_TAG = '\n\nDRAWING_INFO: ';
  function compactPlain(list) {
    const starts = [];
    list.forEach((m, i) => { if (m.role === 'user') starts.push(i); });
    const from = starts.length > KEEP_TURNS ? starts[starts.length - KEEP_TURNS] : 0;
    return list.slice(from);
  }
  function dropOldDrawings(list) {
    for (const m of list) if (m.role === 'user' && m.text && m.text.includes(DRAW_TAG)) m.text = m.text.slice(0, m.text.indexOf(DRAW_TAG));
  }
  async function conversePlain(text) {
    busy = true;
    const thinking = addMsg('sys', 'Thinking…');
    let input = text;
    try {
      for (let turn = 0; turn < 6; turn++) {
        dropOldDrawings(plain);
        plain.push({ role: 'user', text: input + DRAW_TAG + JSON.stringify(drawingInfo()) });
        const reply = await AIProviders.complete({ system: SYSTEM + PLAN, messages: compactPlain(plain), json: true });
        plain.push({ role: 'assistant', text: reply });
        thinking.remove();
        let plan;
        try { plan = AIProviders.extractJSON(reply); } catch (e) { addMsg('bot', fmtText(reply)); break; }
        if (plan.reply) addMsg('bot', fmtText(String(plan.reply)));
        const cmds = Array.isArray(plan.commands) ? plan.commands.map(String) : [];
        if (!cmds.length) break;
        const r = await handleTool({ id: 'plan' + turn, name: 'run_commands', input: { description: plan.description || '', commands: cmds } });
        if (/chose not to run/.test(r.content)) break;
        input = 'RESULT: ' + r.content + '\nIf the result is correct, reply with an empty commands array; otherwise send corrected commands.';
        panel.querySelector('#aiLog').appendChild(thinking);
      }
    } catch (e) {
      thinking.remove();
      note('AI request failed: ' + (e && e.message ? e.message : e), true);
    }
    busy = false;
  }

  function handleTool(u) {
    if (u.name === 'get_drawing_info') {
      addMsg('tool', '🔍 Reading the drawing…');
      return Promise.resolve({ type: 'tool_result', tool_use_id: u.id, content: JSON.stringify(drawingInfo()) });
    }
    if (u.name === 'run_commands') {
      const cmds = (u.input && Array.isArray(u.input.commands)) ? u.input.commands.map(String) : null;
      if (!cmds) return Promise.resolve({ type: 'tool_result', tool_use_id: u.id, content: 'Invalid input: commands must be an array of strings.', is_error: true });
      return new Promise((resolve) => {
        const card = addMsg('tool', `<div><b>Proposed change:</b> ${esc(u.input.description || '')}</div><pre>${esc(cmds.map((c) => (c === '' ? '⏎' : c)).join('\n'))}</pre><div class="ai-actions"><button class="btn primary" data-run>Run</button><button class="btn" data-skip>Skip</button></div>`);
        let settled = false;
        const done = (content, isError) => {
          if (settled) return;
          settled = true; pendingApproval = null;
          resolve({ type: 'tool_result', tool_use_id: u.id, content, is_error: !!isError });
        };
        /* the panel can be closed while this card is waiting: answer the model so the chat does not hang */
        pendingApproval = (reason) => {
          if (!card.isConnected) { done(reason); return; }
          const acts = card.querySelector('.ai-actions');
          if (acts) acts.innerHTML = '<span class="muted">Skipped</span>';
          done(reason);
        };
        card.querySelector('[data-run]').onclick = () => {
          card.querySelector('.ai-actions').innerHTML = '<span class="muted">Ran ✓</span>';
          try {
            const w = W();
            const before = w.api.allEntities().length;
            const hist = document.getElementById('cmdHistory');
            const n0 = hist ? hist.childNodes.length : 0;
            if (!window.WebCADAutomation || !window.WebCADAutomation.runScript) throw new Error('the command runner is not available');
            window.WebCADAutomation.runScript(cmds.join('\n'), { quiet: true });
            const lines = hist ? [...hist.childNodes].slice(n0).map((d) => d.textContent).slice(-40) : [];
            const after = w.api.allEntities().length;
            done(`Ran ${cmds.length} input(s). Objects: ${before} → ${after}.\nCommand-line output:\n${lines.join('\n')}`);
          } catch (e) {
            card.querySelector('.ai-actions').innerHTML = '<span class="muted">Failed</span>';
            done('The commands could not run: ' + ((e && e.message) || e), true);
          }
        };
        card.querySelector('[data-skip]').onclick = () => {
          card.querySelector('.ai-actions').innerHTML = '<span class="muted">Skipped</span>';
          done('The user chose not to run these commands.');
        };
      });
    }
    return Promise.resolve({ type: 'tool_result', tool_use_id: u.id, content: 'Unknown tool.', is_error: true });
  }

  /* ---------------- Markup import + Markup Assist ---------------- */
  function pickImage(cb) {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'image/png,image/jpeg,image/webp,image/gif,image/bmp';
    inp.onchange = () => { const f = inp.files[0]; if (!f) return; const rd = new FileReader(); rd.onload = () => cb(f.name, String(rd.result)); rd.readAsDataURL(f); };
    inp.click();
  }
  function shrink(img, max = 1568) {
    const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.9).split(',')[1];
  }
  function ensureLayer(name, color) {
    const api = W().api;
    if (!api.allLayers().some((l) => l.name === name)) api.allLayers().push(W().newLayer(name, color));
  }
  /* convert normalized markup boxes to drawing entities on the MARKUP layer */
  function placeMarkups(items, im) {
    const api = W().api;
    ensureLayer('MARKUP', 1);
    const toW = (u, v) => P(im.x + u * im.w, im.y + (1 - v) * im.h);
    const th = Math.max(im.w, im.h) / 120;
    let n = 0;
    for (const it of items) {
      if (![it.x, it.y, it.w, it.h].every((v) => typeof v === 'number' && isFinite(v))) continue;
      const a = toW(it.x, it.y + it.h), b = toW(it.x + it.w, it.y);
      const pad = th * 0.6;
      const box = [P(a.x - pad, a.y - pad), P(b.x + pad, a.y - pad), P(b.x + pad, b.y + pad), P(a.x - pad, b.y + pad)];
      if (it.type === 'cloud' || it.type === 'delete' || it.type === 'add' || it.type === 'dimension_change') {
        api.add({ type: 'pline', closed: true, layer: 'MARKUP', ...SmartBlocks.cloudFromPolygon(box, Math.max(th * 1.5, (b.x - a.x) / 8)) });
      }
      const label = (it.type === 'delete' ? 'DELETE: ' : it.type === 'dimension_change' ? 'CHANGE: ' : it.type === 'question' ? '? ' : it.type === 'add' ? 'ADD: ' : '') + (it.text || '');
      if (label.trim()) api.add({ type: 'mtext', layer: 'MARKUP', x: b.x + pad * 2, y: b.y + pad, w: Math.max(im.w / 4, th * 20), h: th, rot: 0, text: label, align: 'left' });
      n++;
    }
    return n;
  }
  function markupImport() {
    pickImage((name, url) => {
      const img = new Image();
      img.onload = () => {
        const ratio = img.naturalHeight / img.naturalWidth;
        W().runGen('MARKUPIMPORT', (function* () {
          const api = W().api;
          const ex = W().extents();
          const defW = ex ? Math.max(10, ex.x2 - ex.x1) : 297;
          const p = yield { type: 'point', prompt: `Lower-left corner of the markup "${name}" <${ex ? `${Ent.fmt(ex.x1)},${Ent.fmt(ex.y1)}` : '0,0'}>`, default: ex ? P(ex.x1, ex.y1) : P(0, 0) };
          const at = p && typeof p.x === 'number' ? p : P(0, 0);
          api.preview = (c) => { const ww = Math.max(G.dist(at, c), 1e-6); return [{ type: 'pline', closed: true, pts: [at, P(at.x + ww, at.y), P(at.x + ww, at.y + ww * ratio), P(at.x, at.y + ww * ratio)] }]; };
          const wv = yield { type: 'distance', prompt: `Width of the markup on the drawing <${Ent.fmt(defW)}>`, base: at, default: defW };
          if (typeof wv !== 'number' || wv <= 0) return;
          ensureLayer('MARKUP', 1);
          const im = { x: at.x, y: at.y, w: wv, h: wv * ratio };
          api.add({ type: 'image', layer: 'MARKUP', x: im.x, y: im.y, w: im.w, h: im.h, rot: 0, src: url, name, fade: 40 });
          W().log('Markup placed on layer MARKUP (faded 40%). Use ALIGN to fit it exactly over the drawing if needed.', 'muted');
          setTimeout(() => assist(img, im, name), 0);
        })());
      };
      img.src = url;
    });
  }
  async function assist(img, im, name) {
    openPanel();
    addMsg('user', `📎 Markup Assist: ${esc(name)}`);
    const thinking = addMsg('sys', 'Reading the markups on the image…');
    try {
      const PROMPT = 'This is a scanned or photographed print of a CAD drawing with review markups (usually in red or another colour, often hand-written). Find every markup: notes, revision clouds, requested dimension changes, deletions, additions and questions. Ignore the original printed drawing content. Call report_markups once with all of them; give each region as fractions of the image (x,y = top-left corner).';
      const SYS = 'You extract review markups from images of marked-up CAD drawings precisely and transcribe hand-writing faithfully.';
      const data = shrink(img);
      const aiCfg = AIProviders.config();
      if (!AIProviders.modelSupportsImages(aiCfg.provider, aiCfg.model)) {
        thinking.remove();
        addMsg('bot', 'The active AI model does not support image input, so this camera/markup image cannot be analysed. Switch to a multimodal model (Claude with vision, GPT-4o / GPT-5, Gemini vision, or a vision-capable local model) and try again.');
        return;
      }
      let found;
      if (isClaude()) {
        const res = await request([{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } }, { type: 'text', text: PROMPT }] }], [MARKUP_TOOL], SYS);
        if (res.stop_reason === 'refusal') { thinking.remove(); note('The model declined to read this image.', true); return; }
        const use = res.content.find((b) => b.type === 'tool_use' && b.name === 'report_markups');
        if (!use) for (const b of res.content) if (b.type === 'text') addMsg('bot', fmtText(b.text));
        found = use && use.input;
      } else {
        const reply = await AIProviders.complete({ system: SYS, json: true, messages: [{ role: 'user', images: [data], text: PROMPT.replace('Call report_markups once with all of them', 'Reply with JSON {"summary": "...", "items": [{"type": "note|cloud|dimension_change|delete|add|question", "text": "...", "x": 0, "y": 0, "w": 0, "h": 0}]}') }] });
        found = AIProviders.extractJSON(reply);
      }
      thinking.remove();
      if (!found || !Array.isArray(found.items)) { note('No markups were reported.', true); return; }
      const items = found.items;
      W().recordChange(() => { placeMarkups(items, im); });
      addMsg('bot', `<b>${items.length} markup(s) found.</b> ${esc(found.summary || '')}<ul>${items.map((it) => `<li><b>${esc(it.type)}</b>: ${esc(it.text)}</li>`).join('')}</ul>They are on layer <b>MARKUP</b> as clouds and notes. Turn the layer off or delete them when the changes are done.`);
    } catch (e) {
      thinking.remove();
      note('Markup Assist failed: ' + (e && e.message ? e.message : e) + '. The markup image is still placed on layer MARKUP.', true);
    }
  }

  /* ---------------- commands ---------------- */
  const IMM = { AI: openPanel, AIASSIST: openPanel, MARKUPIMPORT: markupImport, AISETUP: () => { openPanel(); panel.querySelector('.ai-key').hidden = false; } };
  for (const [name, fn] of Object.entries(IMM)) {
    Commands.defs[name] = [function* () { setTimeout(fn, 0); }, { AI: 'AI Assistant (Claude, GPT, Gemini, local models…): draw, modify and explain by chat', AIASSIST: 'AI Assistant', MARKUPIMPORT: 'Import a marked-up print (image) and let AI place its notes and clouds', AISETUP: 'Choose the AI provider and model and enter its API key' }[name]];
  }
  Object.assign(Commands.aliases, { ASK: 'AI', MARKUP: 'MARKUPIMPORT' });

  window.WebCADAI = { ask, openPanel, drawingInfo, compactHistory, placeMarkups, markupImport, transport: null, get history() { return history; }, SYSTEM, TOOLS };
})();
