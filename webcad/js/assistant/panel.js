// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
/* WebCAD Assistant — the one AI panel. Every message goes through assistant/router.js:
 * local intents and docs first (zero tokens), LLM only as fallback.
 * Drawing changes are previewed, run as one undo step, and placed on the "AI" layer.
 * Uses existing APIs only: window.WebCAD api (allEntities/allLayers/setSelection/zoomWindow),
 * WebCADAutomation.runJS + makeCad (via runJS), WebCADT2DDSL.build/execute, AIProviders. */
'use strict';

(() => {
  if (typeof document === 'undefined') {
    if (typeof module !== 'undefined' && module.exports) module.exports = {};
    return;
  }
  const W = () => window.WebCAD;
  const P = (x, y) => ({ x, y });
  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const fmtText = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\n/g, '<br>');

  let panel = null, busy = false;
  let router = null;
  function getRouter() {
    if (!router) {
      router = window.WebCADAssistantRouter.createRouter({
        getEntities: () => W().api.allEntities(),
        getLayers: () => W().api.allLayers(),
        dev: () => window.AIProviders && window.AIProviders.isDev(),
      });
    }
    return router;
  }

  function buildPanel() {
    panel = document.createElement('div');
    panel.id = 'palAssistant';
    panel.className = 'palette';
    panel.hidden = true;
    panel.innerHTML = `<div class="pal-head"><span>WebCAD Assistant</span><span><button class="pal-close ai-gear" title="AI provider, model, API key, Company mode">⚙</button><button class="pal-close" data-x title="Close">×</button></span></div>
      <div class="pal-body ai">
        <div class="ai-key" hidden>${window.AIProviders.settingsHTML()}</div>
        <div class="ai-quick small"><button class="btn" data-quick="checker">Check drawing</button> <button class="btn" data-quick="bom">BOM</button> <button class="btn" data-quick="select">Select…</button> <button class="btn" data-quick="help">Help…</button></div>
        <div id="asLog" class="ai-log"><div class="ai-msg sys">Ask in plain words — common requests are handled locally with no AI tokens:<br>• “select circles under 10 mm on HOLES layer”<br>• “check the drawing” · “give me a BOM” · “how do I fillet?”<br>• “draw a 200×120 plate with 4 holes” · “write a script to …”</div></div>
        <div class="ai-input"><textarea id="asText" rows="2" placeholder="Ask the WebCAD Assistant… (Enter to send)"></textarea><button class="btn primary" id="asSend">Send</button></div>
        <div class="small muted"><span class="ai-model"></span> · <span class="ai-company" hidden><b>Company mode</b></span> <span class="ai-privacy" hidden>⚠ drawing data included in this request</span> · changes wait for your Accept · <a href="#" id="asClear">new chat</a></div>
      </div>`;
    document.getElementById('viewport').appendChild(panel);
    const $ = (s) => panel.querySelector(s);
    $('[data-x]').onclick = () => { panel.hidden = true; };
    $('.ai-gear').onclick = () => { $('.ai-key').hidden = !$('.ai-key').hidden; };
    window.AIProviders.bindSettings($('.ai-key'), (msg, err) => { note(msg, err); if (!err) $('.ai-key').hidden = true; syncModel(); });
    $('#asSend').onclick = () => ask($('#asText').value);
    $('#asText').addEventListener('keydown', (ev) => { ev.stopPropagation(); if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); ask($('#asText').value); } });
    $('#asClear').onclick = (ev) => { ev.preventDefault(); $('#asLog').innerHTML = ''; if (router) router.reset(); note('New conversation.'); };
    panel.querySelectorAll('[data-quick]').forEach((b) => {
      b.onclick = () => {
        const q = b.dataset.quick;
        if (q === 'checker') ask('check the drawing');
        else if (q === 'bom') ask('give me a BOM');
        else if (q === 'select') { $('#asText').value = 'select '; $('#asText').focus(); }
        else { $('#asText').value = 'how do I '; $('#asText').focus(); }
      };
    });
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

  function syncModel() {
    if (!panel) return;
    panel.querySelector('.ai-model').textContent = 'AI: ' + window.AIProviders.label();
    panel.querySelector('.ai-company').hidden = !window.AIProviders.config().companyMode;
  }
  function openPanel() { if (!panel) buildPanel(); panel.hidden = false; syncModel(); setTimeout(() => panel.querySelector('#asText').focus(), 0); }
  function addMsg(cls, html) {
    const el = document.createElement('div');
    el.className = 'ai-msg ' + cls;
    el.innerHTML = html;
    const log = panel.querySelector('#asLog');
    log.appendChild(el); log.scrollTop = log.scrollHeight;
    return el;
  }
  const note = (t, err) => addMsg(err ? 'err' : 'sys', esc(t));

  function ensureAILayer() {
    const w = W();
    if (!w.api.allLayers().some((l) => l.name === 'AI')) w.api.allLayers().push(w.newLayer('AI', 6));
  }

  function zoomToIssue(issue) {
    const w = W();
    const ent = (w.api.allEntities() || []).find((e) => e.id === issue.entityId);
    let b = issue.bbox;
    try { if (ent && window.Ent && window.Ent.bbox) b = window.Ent.bbox(ent); } catch (e) { /* fall back to checker bbox */ }
    if (issue.entityId != null) { try { w.api.setSelection([issue.entityId]); } catch (e) { /* ignore */ } }
    if (!b) return;
    const mx = Math.max(b.x2 - b.x1, 1) * 0.25, my = Math.max(b.y2 - b.y1, 1) * 0.25;
    w.api.zoomWindow(P(b.x1 - mx, b.y1 - my), P(b.x2 + mx, b.y2 + my));
  }

  function renderChecker(res) {
    if (!res.issues.length) { addMsg('bot', 'Drawing check: <b>no problems found</b> ✓'); return; }
    const counts = Object.entries(res.counts || {}).map(([k, n]) => `${k}×${n}`).join(', ');
    const el = addMsg('bot', `<b>Drawing check — ${res.issues.length} issue(s)</b> (${esc(counts)}). Click one to zoom to it:`);
    const list = document.createElement('div');
    res.issues.forEach((issue, i) => {
      const b = document.createElement('button');
      b.className = 'btn ai-issue'; b.style.display = 'block'; b.style.margin = '2px 0'; b.style.textAlign = 'left';
      b.textContent = `${issue.rule}: ${issue.message}`;
      b.onclick = () => zoomToIssue(issue);
      list.appendChild(b);
    });
    el.appendChild(list);
  }

  function renderBom(res) {
    if (!res.total) { addMsg('bot', 'BOM: no block inserts found in this drawing.'); return; }
    const fast = res.rows.filter((r) => r.kind === 'fastener').reduce((n, r) => n + r.count, 0);
    const rows = res.rows.map((r) => `<tr><td>${esc(r.name)}</td><td>${esc(r.kind)}</td><td>${r.count}</td><td>${esc(Object.entries(r.attribs || {}).map(([k, v]) => `${k}=${v}`).join('; '))}</td></tr>`).join('');
    const el = addMsg('bot', `<b>BOM</b> — ${res.total} insert(s)${fast ? `, ${fast} fastener(s)` : ''}:<table class="t2d-table"><tbody><tr><td><b>Name</b></td><td><b>Kind</b></td><td><b>Count</b></td><td><b>Attributes</b></td></tr>${rows}</tbody></table>`);
    const btn = document.createElement('button');
    btn.className = 'btn'; btn.textContent = 'Export CSV';
    btn.onclick = () => {
      const blob = new Blob([res.csv], { type: 'text/csv' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = 'bom.csv'; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
    el.appendChild(document.createElement('div')).appendChild(btn);
  }

  function renderPreview(built) {
    const D = window.WebCADT2DDSL;
    const spec = built.spec || {};
    const assumptions = (built.assumptions || spec.assumptions || []).filter((a) => typeof a === 'string' && a.trim());
    const questions = (built.questions || spec.questions || []).filter((q) => typeof q === 'string' && q.trim());
    const summary = (built.measure && built.measure.summary) || [];
    const mismatches = (built.checks && !built.checks.ok) ? built.checks.mismatches : [];
    const el = document.createElement('div');
    el.className = 'ai-msg tool';
    el.innerHTML = `<b>Preview</b> — ${esc(built.source === 'local' ? 'local fast path (no AI call)' : 'Text-to-Drawing')} · goes on layer <b>AI</b>
      ${assumptions.length ? `<div><b>Assumptions:</b><ul>${assumptions.map((a) => `<li>${esc(a)}</li>`).join('')}</ul></div>` : ''}
      ${summary.length ? `<div><b>Measured:</b><ul>${summary.map((s) => `<li>${esc(s)}</li>`).join('')}</ul></div>` : ''}
      ${mismatches.length ? `<div class="err"><b>Checks failed:</b><ul>${mismatches.map((m) => `<li>${esc(m)}</li>`).join('')}</ul></div>` : ''}
      ${questions.length ? `<div class="err"><b>Questions:</b><ul>${questions.map((q) => `<li>${esc(q)}</li>`).join('')}</ul></div>` : ''}
      <details><summary class="small muted">DSL</summary><pre>${esc(built.dsl || '')}</pre></details>
      ${questions.length && !spec.entities.length ? '<div class="small muted">Answer the questions and ask again.</div>' : `<div class="ai-actions"><button class="btn primary" data-acc>Accept</button><button class="btn" data-edit>Edit params</button><button class="btn" data-can>Cancel</button></div>`}
      <div class="as-edit" hidden></div><div class="as-done small muted"></div>`;
    panel.querySelector('#asLog').appendChild(el);
    el.scrollIntoView({ block: 'nearest' });
    const done = el.querySelector('.as-done');
    el.querySelector('[data-can]').onclick = () => el.remove();
    const acc = el.querySelector('[data-acc]');
    if (acc) acc.onclick = async () => {
      acc.disabled = true;
      try {
        const res = await D.execute(spec, { layerName: 'AI' });
        done.innerHTML = `Inserted ${res.added.length} object(s) on layer AI${res.exact ? ' (exact OCC solid)' : ''}. <button class="btn" data-undo>Undo</button>`;
        done.querySelector('[data-undo]').onclick = () => { const w = W(); if (w.undo) w.undo(); done.textContent = 'Drawing undone.'; };
      } catch (e) {
        done.innerHTML = `<span class="err">Failed: ${esc(e && e.message ? e.message : e)}</span>`;
        acc.disabled = false;
      }
    };
    const editBtn = el.querySelector('[data-edit]');
    if (editBtn) editBtn.onclick = () => {
      const box = el.querySelector('.as-edit');
      if (!box.hidden) { box.hidden = true; return; }
      box.hidden = false; box.innerHTML = '';
      const lines = String(built.dsl || '').split('\n');
      lines.forEach((line, li) => {
        if (!/^[A-Z]\s/.test(line) || /^(A|Q|U|X)\b/.test(line)) return;
        const row = document.createElement('div');
        line.replace(/([\w]+)=([^\s]+)/g, (whole, k, v) => {
          const inp = document.createElement('input');
          inp.className = 'as-param'; inp.dataset.line = li; inp.dataset.key = k; inp.value = v; inp.size = 8; inp.title = `${k}= (line ${li + 1})`;
          row.appendChild(document.createTextNode(`${k}=`)); row.appendChild(inp); row.appendChild(document.createTextNode(' '));
          return whole;
        });
        if (row.childNodes.length) box.appendChild(row);
      });
      const rebuild = document.createElement('button');
      rebuild.className = 'btn primary'; rebuild.textContent = 'Rebuild';
      rebuild.onclick = () => {
        const next = lines.slice();
        box.querySelectorAll('.as-param').forEach((inp) => { next[+inp.dataset.line] = next[+inp.dataset.line].replace(new RegExp(`\\b${inp.dataset.key}=[^\\s]+`), `${inp.dataset.key}=${inp.value}`); });
        const rebuilt = D.build(next.join('\n'));
        if (!rebuilt.ok) { done.innerHTML = `<span class="err">${esc((rebuilt.errors || []).join('; '))}</span>`; return; }
        el.remove(); renderPreview(rebuilt);
      };
      box.appendChild(rebuild);
    };
  }

  function renderScript(res) {
    const el = addMsg('tool', `<div><b>Script preview</b>${res.validation && res.validation.ok ? '' : ' — <span class="err">rejected</span>'}</div><pre>${esc(res.script)}</pre>`);
    if (!res.validation || !res.validation.ok) {
      const probs = document.createElement('div');
      probs.className = 'err';
      probs.innerHTML = `<b>Rejected:</b><ul>${(res.validation.problems || []).map((p) => `<li>${esc(p)}</li>`).join('')}</ul>`;
      el.appendChild(probs);
      return;
    }
    const acts = document.createElement('div');
    acts.className = 'ai-actions';
    acts.innerHTML = '<button class="btn primary" data-run>Run on layer AI</button><button class="btn" data-can>Cancel</button>';
    el.appendChild(acts);
    acts.querySelector('[data-can]').onclick = () => el.remove();
    acts.querySelector('[data-run]').onclick = () => {
      const w = W();
      ensureAILayer();
      const prev = w.doc.currentLayer;
      let ok = false;
      try {
        if (!window.WebCADAutomation || !window.WebCADAutomation.runJS) throw new Error('the script runner is not available');
        w.api.setCurrentLayer('AI');
        ok = window.WebCADAutomation.runJS(res.script);
      } catch (e) {
        addMsg('err', 'Script failed: ' + esc(e && e.message ? e.message : e));
      } finally {
        try { w.api.setCurrentLayer(prev); } catch (e) { /* ignore */ }
      }
      acts.innerHTML = ok ? '<span class="muted">Ran on layer AI ✓ (one undo step)</span>' : '<span class="err">Script did not run.</span>';
    };
  }

  function render(res, text) {
    switch (res.route) {
      case 'checker': renderChecker(res); break;
      case 'bom': renderBom(res); break;
      case 'select': case 'llm-select': {
        try { W().api.setSelection(res.ids || []); } catch (e) { /* ignore */ }
        addMsg('bot', `Selected <b>${(res.ids || []).length}</b> object(s) — ${esc(window.WebCADAssistantSelect ? window.WebCADAssistantSelect.describe(res.filter) : '')}.`);
        break;
      }
      case 'llm-select-failed': addMsg('bot', fmtText('I could not turn that into a selection filter. Closest reading from the model:\n' + res.reply)); break;
      case 'docs': addMsg('bot', fmtText(res.answer)); break;
      case 'error-known': addMsg('bot', `<b>${esc(res.cmd || 'Error')}:</b> ${esc(res.fix)}`); break;
      case 'llm-error': addMsg('bot', fmtText(res.reply)); break;
      case 'llm-help': case 'llm': addMsg('bot', fmtText(res.reply)); break;
      case 't2d-local': case 't2d-llm': renderPreview(res.built); break;
      case 'llm-script': renderScript(res); break;
      case 'error': addMsg('err', 'Failed: ' + esc((res.errors || []).join('; '))); break;
      case 'empty': break;
      default: addMsg('bot', fmtText(res.reply || '')); break;
    }
  }

  async function ask(text) {
    text = (text || '').trim();
    if (!text || busy) return;
    if (!panel) buildPanel();
    busy = true;
    panel.querySelector('#asText').value = '';
    addMsg('user', esc(text));
    const privacy = panel.querySelector('.ai-privacy');
    const Ctx = window.WebCADAssistantContext;
    const r = getRouter();
    let classified = null;
    try { classified = r.classify(text); } catch (e) { /* ignore */ }
    const willLLM = classified && (/^llm/.test(classified.route) || classified.route === 't2d-create');
    const includeCtx = willLLM && Ctx && Ctx.refers(text);
    if (includeCtx) privacy.hidden = false;
    const thinking = addMsg('sys', willLLM ? 'Thinking…' : 'Working locally…');
    try {
      const res = await r.handle(text);
      thinking.remove();
      render(res, text);
    } catch (e) {
      thinking.remove();
      if (Ctx && Ctx.noteError) Ctx.noteError((e && e.message) || String(e));
      note('Failed: ' + ((e && e.message) || e), true);
    } finally {
      privacy.hidden = true;
      busy = false;
    }
  }

  Commands.defs.ASSISTANT = [function* () { setTimeout(openPanel, 0); }, 'WebCAD Assistant: ask, select, check, BOM and draw (local-first)'];
  Object.assign(Commands.aliases, { AICHAT: 'ASSISTANT', ASKWEB: 'ASSISTANT' });

  window.WebCADAssistantPanel = { openPanel, ask };
  if (typeof module !== 'undefined' && module.exports) module.exports = { openPanel, ask };
})();
