/* WebCAD — AI providers: one interface over Anthropic, OpenAI-compatible APIs, Google Gemini and local models.
 * complete({ system, messages, json }) -> text
 *   messages: [{ role: 'user' | 'assistant', text, images?: [base64 JPEG] }]
 * Desktop: requests go through Rust (ai_call), which adds the API key and only talks to known hosts / localhost.
 * Browser: direct fetch with keys kept in this browser (many providers block browser calls; use the desktop app). */
'use strict';

const AIProviders = (() => {
  const LS = 'webcad.ai.cfg.v1';
  /* shape: request/response format.  json: provider supports a JSON response mode.  key: needs an API key */
  const PROVIDERS = {
    anthropic: { label: 'Anthropic Claude', shape: 'anthropic', url: 'https://api.anthropic.com/v1/messages', model: 'claude-opus-5-5', key: true, hint: 'console.anthropic.com' },
    openai: { label: 'OpenAI', shape: 'openai', url: 'https://api.openai.com/v1/chat/completions', model: 'gpt-5', key: true, json: true, hint: 'platform.openai.com' },
    gemini: { label: 'Google Gemini', shape: 'gemini', url: 'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent', model: 'gemini-2.5-pro', key: true, json: true, hint: 'aistudio.google.com' },
    openrouter: { label: 'OpenRouter (many models)', shape: 'openai', url: 'https://openrouter.ai/api/v1/chat/completions', model: 'openai/gpt-5', key: true, hint: 'openrouter.ai — one key for models from many companies' },
    mistral: { label: 'Mistral', shape: 'openai', url: 'https://api.mistral.ai/v1/chat/completions', model: 'mistral-large-latest', key: true, json: true, hint: 'console.mistral.ai' },
    groq: { label: 'Groq', shape: 'openai', url: 'https://api.groq.com/openai/v1/chat/completions', model: 'llama-3.3-70b-versatile', key: true, json: true, hint: 'console.groq.com' },
    deepseek: { label: 'DeepSeek', shape: 'openai', url: 'https://api.deepseek.com/chat/completions', model: 'deepseek-chat', key: true, json: true, hint: 'platform.deepseek.com' },
    xai: { label: 'xAI Grok', shape: 'openai', url: 'https://api.x.ai/v1/chat/completions', model: 'grok-4', key: true, hint: 'console.x.ai' },
    ollama: { label: 'Ollama (local, free)', shape: 'openai', url: 'http://localhost:11434/v1/chat/completions', model: 'qwen2.5-coder:14b', key: false, hint: 'Install Ollama, then e.g.  ollama pull qwen2.5-coder:14b  (vision: llama3.2-vision)' },
    lmstudio: { label: 'LM Studio (local, free)', shape: 'openai', url: 'http://localhost:1234/v1/chat/completions', model: 'local-model', key: false, hint: 'Start the LM Studio local server and load a model' },
    custom: { label: 'Custom (OpenAI-compatible)', shape: 'openai', url: '', model: '', key: true, hint: 'Any server with an OpenAI-style /chat/completions endpoint' },
  };
  const CLAUDE_FALLBACK_MODELS = ['claude-opus-5-5', 'claude-fable-5-2', 'claude-fable-5-1', 'claude-opus-5', 'claude-sonnet-5-5'];

  function config() {
    let c = {};
    try { c = JSON.parse(localStorage.getItem(LS) || '{}'); } catch (e) { /* ignore */ }
    const provider = PROVIDERS[c.provider] ? c.provider : 'anthropic';
    const per = (c.per || {})[provider] || {};
    return { provider, model: per.model || PROVIDERS[provider].model, url: per.url || PROVIDERS[provider].url, all: c };
  }
  function saveConfig(provider, model, url) {
    const c = config().all;
    c.provider = provider;
    c.per = c.per || {};
    c.per[provider] = { model, url };
    try { localStorage.setItem(LS, JSON.stringify(c)); } catch (e) { /* ignore */ }
  }
  const isDesktop = () => !!(window.WebCADDesktop && window.__TAURI__);

  /* ---------- request builders (pure, testable) ---------- */
  function build(provider, model, url, { system, messages, json, maxTokens = 16000 }) {
    const P = PROVIDERS[provider];
    if (P.shape === 'anthropic') {
      const body = {
        model, max_tokens: maxTokens, system: json ? system + '\n\nReply with a single JSON object only, no other text.' : system,
        messages: messages.map((m) => ({ role: m.role, content: [...(m.images || []).map((d) => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: d } })), { type: 'text', text: m.text }] })),
      };
      if (CLAUDE_FALLBACK_MODELS.includes(model)) body.fallbacks = 'default';
      return { url, body };
    }
    if (P.shape === 'gemini') {
      return {
        url: url.replace('{model}', encodeURIComponent(model)),
        body: {
          systemInstruction: { parts: [{ text: system }] },
          contents: messages.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [...(m.images || []).map((d) => ({ inline_data: { mime_type: 'image/jpeg', data: d } })), { text: m.text }] })),
          generationConfig: json ? { responseMimeType: 'application/json' } : {},
        },
      };
    }
    // OpenAI-compatible chat completions
    const body = {
      model,
      messages: [{ role: 'system', content: system + (json ? '\n\nReply with a single JSON object only.' : '') }, ...messages.map((m) => ({
        role: m.role,
        content: m.images && m.images.length ? [{ type: 'text', text: m.text }, ...m.images.map((d) => ({ type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + d } }))] : m.text,
      }))],
    };
    if (json && P.json) body.response_format = { type: 'json_object' };
    if (provider === 'openai') body.max_completion_tokens = maxTokens;
    return { url, body };
  }
  function parse(provider, res) {
    const P = PROVIDERS[provider];
    if (P.shape === 'anthropic') {
      if (res.stop_reason === 'refusal') throw new Error('The model declined this request.');
      return (res.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
    }
    if (P.shape === 'gemini') {
      const c = res.candidates && res.candidates[0];
      if (!c) throw new Error((res.promptFeedback && res.promptFeedback.blockReason) ? 'Blocked: ' + res.promptFeedback.blockReason : 'Empty response from Gemini.');
      return ((c.content && c.content.parts) || []).map((p) => p.text || '').join('');
    }
    const ch = res.choices && res.choices[0];
    if (!ch) throw new Error((res.error && res.error.message) || 'Empty response.');
    const c = ch.message && ch.message.content;
    return Array.isArray(c) ? c.map((p) => p.text || '').join('') : (c || '');
  }

  /* ---------- transport ---------- */
  async function transport(provider, url, body) {
    if (window.WebCADAI && window.WebCADAI.transport) return window.WebCADAI.transport(body, provider, url);
    if (isDesktop()) return window.__TAURI__.core.invoke('ai_call', { provider, url, body });
    // browser (testing only): keys in localStorage
    let key = '';
    try { key = localStorage.getItem('webcad.ai.key.' + provider) || (provider === 'anthropic' ? localStorage.getItem('webcad.anthropic.key') || '' : ''); } catch (e) { /* ignore */ }
    const headers = { 'content-type': 'application/json' };
    if (provider === 'anthropic') Object.assign(headers, { 'x-api-key': key, 'anthropic-version': '2026-10-21', 'anthropic-beta': 'server-side-fallback-2026-07-01', 'anthropic-dangerous-direct-browser-access': 'true' });
    else if (provider === 'gemini') headers['x-goog-api-key'] = key;
    else if (key) headers.authorization = 'Bearer ' + key;
    const r = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const detail = (j.error && (j.error.message || j.error)) || '';
      const why = { 401: 'The API key was rejected (401): it is wrong, expired or revoked.', 402: 'Billing problem (402): add credit in your AI provider\'s console.',
        403: 'Access denied (403): the key works, but this account may not use this model or service. Check billing, workspace/organization permissions, identity verification and country availability in the provider\'s console.',
        404: 'Not found (404): check the model name and server address.', 429: 'Rate limited or out of credit (429).' }[r.status] || `AI service error ${r.status}.`;
      throw new Error(`${why} ${detail}`.trim());
    }
    return j;
  }
  async function complete(opts) {
    const c = config();
    if (!c.model) throw new Error('Choose a model in AI settings (⚙).');
    if (!c.url) throw new Error('Enter the server address in AI settings (⚙).');
    const { url, body } = build(c.provider, c.model, c.url, opts);
    const res = await transport(c.provider, url, body);
    return parse(c.provider, res);
  }
  /* pull the first JSON object out of a reply (models sometimes add fences or prose) */
  function extractJSON(text) {
    const t = String(text).replace(/^﻿/, '');
    try { return JSON.parse(t); } catch (e) { /* continue */ }
    const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence) { try { return JSON.parse(fence[1]); } catch (e) { /* continue */ } }
    const s = t.indexOf('{');
    if (s >= 0) {
      let depth = 0, inStr = false, escp = false;
      for (let i = s; i < t.length; i++) {
        const ch = t[i];
        if (inStr) { if (escp) escp = false; else if (ch === '\\') escp = true; else if (ch === '"') inStr = false; continue; }
        if (ch === '"') inStr = true; else if (ch === '{') depth++; else if (ch === '}' && --depth === 0) { try { return JSON.parse(t.slice(s, i + 1)); } catch (e) { break; } }
      }
    }
    throw new Error('The model did not return valid JSON. Try again or use a stronger model.');
  }

  /* ---------- settings UI (shared by AI panels) ---------- */
  function settingsHTML() {
    return `<div class="ai-set">
      <label>Provider <select data-ai="provider">${Object.entries(PROVIDERS).map(([k, p]) => `<option value="${k}">${p.label}</option>`).join('')}</select></label>
      <label>Model <input data-ai="model" spellcheck="false"></label>
      <label data-ai-row="url">Server address <input data-ai="url" spellcheck="false"></label>
      <label data-ai-row="key">API key <input data-ai="key" type="password" placeholder="leave empty to keep the saved key"></label>
      <div class="small muted" data-ai="hint"></div>
      <div class="small" data-ai="keystate"></div>
      <div class="ai-set-btns"><button class="btn" data-ai="test">Test connection</button><button class="btn primary" data-ai="save">Save</button></div>
      <div class="small" data-ai="testres" style="white-space:pre-wrap;overflow-wrap:anywhere"></div>
    </div>`;
  }
  function bindSettings(root, onSaved) {
    const q = (k) => root.querySelector(`[data-ai="${k}"]`);
    const fill = (prov) => {
      const c = config();
      const per = (c.all.per || {})[prov] || {};
      const P = PROVIDERS[prov];
      q('provider').value = prov;
      q('model').value = per.model || P.model;
      q('url').value = per.url || P.url;
      root.querySelector('[data-ai-row="url"]').style.display = ['custom', 'ollama', 'lmstudio'].includes(prov) ? '' : 'none';
      root.querySelector('[data-ai-row="key"]').style.display = P.key || prov === 'custom' ? '' : 'none';
      q('hint').textContent = P.hint + (isDesktop() ? '' : '  (In a browser most providers block direct calls; the desktop app works with all of them.)');
      showKeyState(prov);
    };
    async function showKeyState(prov) {
      const el = q('keystate');
      if (!PROVIDERS[prov].key && prov !== 'custom') { el.textContent = 'No API key needed.'; el.style.color = ''; return; }
      let has = false;
      try {
        if (isDesktop()) has = await window.__TAURI__.core.invoke('ai_key_status', { provider: prov });
        else has = !!localStorage.getItem('webcad.ai.key.' + prov);
      } catch (e) { has = false; }
      el.textContent = has ? 'API key saved ✓' : 'No API key saved for this provider yet — paste it above and press Save.';
      el.style.color = has ? '#3fd36b' : '#f2c66d';
    }
    fill(config().provider);
    q('provider').onchange = () => fill(q('provider').value);
    async function doSave(notify) {
      const prov = q('provider').value, model = q('model').value.trim(), url = q('url').value.trim(), key = q('key').value.trim();
      saveConfig(prov, model, url);
      try {
        if (isDesktop()) {
          if (['custom', 'ollama', 'lmstudio'].includes(prov) && url) await window.__TAURI__.core.invoke('ai_allow_host', { url });
          if (key) await window.__TAURI__.core.invoke('ai_set_key', { provider: prov, key });
        } else if (key) localStorage.setItem('webcad.ai.key.' + prov, key);
        q('key').value = '';
        showKeyState(prov);
        if (notify && onSaved) onSaved(`AI settings saved: ${PROVIDERS[prov].label}, model ${model}.`);
        return true;
      } catch (e) { if (onSaved) onSaved('Could not save: ' + e, true); return false; }
    }
    q('save').onclick = () => doSave(true);
    q('test').onclick = async () => {
      const out = q('testres');
      if (!(await doSave(false))) return;
      out.style.color = ''; out.textContent = 'Testing…';
      try {
        const reply = await complete({ system: 'Reply with the single word OK.', messages: [{ role: 'user', text: 'Connection test' }], maxTokens: 1024 });
        out.style.color = '#3fd36b';
        out.textContent = `Connected ✓  ${label()}${reply ? `  (reply: ${String(reply).trim().slice(0, 40)})` : ''}`;
      } catch (e) {
        out.style.color = '#ff6b6b';
        out.textContent = 'Not connected: ' + ((e && e.message) || e);
      }
    };
    root.addEventListener('keydown', (ev) => ev.stopPropagation());
  }
  const label = () => { const c = config(); return `${PROVIDERS[c.provider].label} · ${c.model}`; };

  return { PROVIDERS, config, saveConfig, build, parse, complete, extractJSON, settingsHTML, bindSettings, label, transport };
})();
