/* Cadora — AI providers: one interface over Anthropic, OpenAI-compatible APIs, Google Gemini and local models.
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
    gemini: { label: 'Google Gemini', shape: 'gemini', url: 'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent', model: 'gemini-3.8-flash', key: true, json: true, hint: 'aistudio.google.com' },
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
  /* Common model names, offered as suggestions so a retired name is easy to replace. */
  const MODEL_SUGGESTIONS = {
    anthropic: ['claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-5', 'claude-fable-5-2'],
    openai: ['gpt-5', 'gpt-5-mini', 'gpt-4.1'],
    gemini: ['gemini-3.8-flash', 'gemini-3.8-pro', 'gemini-3.5-flash-lite', 'gemini-3-flash'],
    openrouter: ['openai/gpt-5', 'anthropic/claude-opus-5', 'google/gemini-3.8-flash'],
    mistral: ['mistral-large-latest', 'mistral-medium-latest'],
    groq: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant'],
    deepseek: ['deepseek-chat', 'deepseek-reasoner'],
    xai: ['grok-4', 'grok-3'],
    ollama: ['qwen2.5-coder:7b', 'qwen2.5-coder:14b', 'llama3.2-vision'],
    lmstudio: ['local-model'],
    custom: [],
  };
  /* Models providers have retired: an old saved or default name is replaced automatically. */
  const RETIRED_MODELS = {
    gemini: { 'gemini-2.5-pro': 'gemini-3.8-flash', 'gemini-2.0-flash': 'gemini-3.8-flash', 'gemini-1.5-pro': 'gemini-3.8-flash' },
    openai: { 'gpt-4o': 'gpt-5', 'gpt-4-turbo': 'gpt-5' },
    anthropic: { 'claude-3-5-sonnet-20241022': 'claude-opus-5-5', 'claude-3-5-sonnet-latest': 'claude-opus-5-5' },
  };

  /* Models whose API id is a lower-case, hyphenated name. Cloud deployments (custom) keep whatever the user typed. */
  const FLEXIBLE_MODEL = ['anthropic', 'openai', 'gemini', 'openrouter', 'mistral', 'groq', 'deepseek', 'xai'];
  /**
   * API ids are lower-case and hyphenated; Gemini also rejects a leading "models/" here because the URL
   * already contains /models/{model}. Copying the name shown in a console ("Gemini 3.5 Flash Lite")
   * used to reach the server unchanged and fail with 400.
   */
  function normalizeModel(provider, name) {
    let m = String(name == null ? '' : name).trim();
    if (!FLEXIBLE_MODEL.includes(provider)) return m;
    return m.replace(/^models\//i, '').replace(/\s+/g, '-').toLowerCase();
  }

  function config() {
    let c = {};
    try { c = JSON.parse(localStorage.getItem(LS) || '{}'); } catch (e) { /* ignore */ }
    const provider = PROVIDERS[c.provider] ? c.provider : 'anthropic';
    const per = (c.per || {})[provider] || {};
    /* a saved provider default that has since been retired must not keep failing with 404 */
    const retired = RETIRED_MODELS[provider] || {};
    const raw = per.model || PROVIDERS[provider].model;
    const migrated = retired[raw] || raw;
    const model = normalizeModel(provider, migrated);
    return { provider, model, modelRaw: migrated, modelCorrected: model !== migrated, url: per.url || PROVIDERS[provider].url, companyMode: c.companyMode === true, all: c };
  }
  function saveConfig(provider, model, url) {
    const c = config().all;
    c.provider = provider;
    c.per = c.per || {};
    c.per[provider] = { model, url };
    try { localStorage.setItem(LS, JSON.stringify(c)); } catch (e) { /* ignore */ }
  }
  /* Company mode: hosted providers are blocked; only local Ollama / LM Studio may be used. */
  const COMPANY_LOCAL = ['ollama', 'lmstudio'];
  function setCompanyMode(on) {
    const c = config().all;
    c.companyMode = !!on;
    try { localStorage.setItem(LS, JSON.stringify(c)); } catch (e) { /* ignore */ }
  }
  function companyBlocked(provider) {
    return config().companyMode && !COMPANY_LOCAL.includes(provider);
  }
  const isDesktop = () => !!(window.WebCADDesktop && window.__TAURI__);
  const TIMEOUT_MS = 120000;
  const labelFor = (p) => (PROVIDERS[p] && PROVIDERS[p].label) || p;
  const hostOf = (u) => { try { return new URL(u).host; } catch (e) { return u; } };
  /* the key the browser transport would send (older builds stored Anthropic's key under another name) */
  const keyNames = (provider) => ['webcad.ai.key.' + provider].concat(provider === 'anthropic' ? ['webcad.anthropic.key'] : []);
  function rememberKeys() { return config().all.rememberKey === true; }
  function setRememberKeys(on) {
    const c = config().all;
    c.rememberKey = !!on;
    try { localStorage.setItem(LS, JSON.stringify(c)); } catch (e) { /* ignore */ }
  }
  /* Keys are session-only by default. Older builds stored them in localStorage; move such a key to
     sessionStorage on first read unless the user explicitly opted in to remembering it. */
  function savedKey(provider) {
    const names = keyNames(provider);
    try {
      for (const n of names) { const v = sessionStorage.getItem(n); if (v) return v; }
      const remember = rememberKeys();
      for (const n of names) {
        const v = localStorage.getItem(n);
        if (!v) continue;
        if (!remember) {
          try { sessionStorage.setItem(n, v); localStorage.removeItem(n); } catch (e) { /* keep reading it */ }
        }
        return v;
      }
    } catch (e) { return ''; }
    return '';
  }
  function storeKey(provider, key, remember) {
    const names = keyNames(provider);
    const keep = remember ? localStorage : sessionStorage;
    const drop = remember ? sessionStorage : localStorage;
    for (const n of names) { try { drop.removeItem(n); } catch (e) { /* ignore */ } }
    keep.setItem(names[0], key);
  }
  /* true when a key is available: Rust checks saved keys and environment variables, the browser checks storage */
  async function hasKey(provider) {
    if (!PROVIDERS[provider] || !PROVIDERS[provider].key) return true;
    if (isDesktop()) {
      try { return !!(await window.__TAURI__.core.invoke('ai_key_status', { provider })); } catch (e) { return false; }
    }
    return !!savedKey(provider);
  }
  const noKeyMessage = (provider) =>
    `No API key saved for ${labelFor(provider)}. Open the AI settings (⚙), paste a key from ${PROVIDERS[provider].hint} and press Save.`;

  /* ---------- request builders (pure, testable) ---------- */
  /* models that refuse a request which sets the temperature */
  const fixedTemperature = (model) => /(^|\/)(claude|gpt-5|o\d)/i.test(String(model || ''));
  function build(provider, model, url, { system, messages, json, maxTokens = 16000, temperature = 0, cache = true }) {
    const P = PROVIDERS[provider];
    if (P.shape === 'anthropic') {
      const sysText = json ? system + '\n\nReply with a single JSON object only, no other text.' : system;
      const body = {
        model, max_tokens: maxTokens,
        /* Anthropic prompt caching: cache_control marks the stable system prefix as reusable.
           Short prompts are simply not cached by the provider; long ones are. */
        system: cache ? [{ type: 'text', text: sysText, cache_control: { type: 'ephemeral' } }] : sysText,
        messages: messages.map((m) => ({ role: m.role, content: [...(m.images || []).map((d) => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: d } })), { type: 'text', text: m.text }] })),
      };
      if (CLAUDE_FALLBACK_MODELS.includes(model)) body.fallbacks = 'default';
      return { url, body };
    }
    if (P.shape === 'gemini') {
      const generationConfig = { temperature, maxOutputTokens: maxTokens };
      if (json) generationConfig.responseMimeType = 'application/json';
      return {
        url: url.replace('{model}', encodeURIComponent(model)),
        body: {
          systemInstruction: { parts: [{ text: system }] },
          contents: messages.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [...(m.images || []).map((d) => ({ inline_data: { mime_type: 'image/jpeg', data: d } })), { text: m.text }] })),
          generationConfig,
        },
      };
    }
    // OpenAI-compatible chat completions
    const body = {
      model, ...(fixedTemperature(model) ? {} : { temperature }),
      messages: [{ role: 'system', content: system + (json ? '\n\nReply with a single JSON object only.' : '') }, ...messages.map((m) => ({
        role: m.role,
        content: m.images && m.images.length ? [{ type: 'text', text: m.text }, ...m.images.map((d) => ({ type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + d } }))] : m.text,
      }))],
    };
    if (json && P.json) body.response_format = { type: 'json_object' };
    if (provider === 'openai') body.max_completion_tokens = maxTokens;
    else body.max_tokens = maxTokens;
    if (cache && provider === 'openai') body.prompt_cache_key = 'webcad-t2d';
    return { url, body };
  }

  /* Dev-only token accounting. Set WebCAD_DEV=1, ?dev=1 or localStorage webcad.dev=1. */
  function isDev() {
    try {
      if (typeof globalThis !== 'undefined' && globalThis.WebCAD_DEV) return true;
      if (typeof location !== 'undefined' && /(?:^|[?&])dev=1(?:&|$)/.test(location.search || '')) return true;
      if (typeof localStorage !== 'undefined' && localStorage.getItem('webcad.dev') === '1') return true;
      if (typeof location !== 'undefined' && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname || '')) return true;
    } catch (e) { /* ignore */ }
    return false;
  }
  function usageOf(provider, res) {
    const P = PROVIDERS[provider] || {};
    if (P.shape === 'anthropic' && res.usage) return { input: res.usage.input_tokens, output: res.usage.output_tokens, cached: res.usage.cache_read_input_tokens };
    if (P.shape === 'gemini' && res.usageMetadata) return { input: res.usageMetadata.promptTokenCount, output: res.usageMetadata.candidatesTokenCount, cached: res.usageMetadata.cachedContentTokenCount };
    if (res.usage) return { input: res.usage.prompt_tokens, output: res.usage.completion_tokens, cached: res.usage.prompt_tokens_details && res.usage.prompt_tokens_details.cached_tokens };
    return null;
  }
  /* what the bill counts: everything sent, also what was put in the cache or came from it, and everything written, also the thinking */
  function billed(provider, res) {
    const P = PROVIDERS[provider] || {}, n = (v) => (Number.isFinite(v) && v > 0 ? v : 0), u = (res && (res.usage || res.usageMetadata)) || null; if (!u) return null;
    const r = P.shape === 'anthropic' ? { sent: n(u.input_tokens) + n(u.cache_creation_input_tokens) + n(u.cache_read_input_tokens), got: n(u.output_tokens) } : P.shape === 'gemini' ? { sent: n(u.promptTokenCount), got: n(u.candidatesTokenCount) + n(u.thoughtsTokenCount) } : { sent: n(u.prompt_tokens), got: n(u.completion_tokens) };
    return r.sent || r.got ? r : null;
  }
  const sessionUsage = { input: 0, output: 0, cached: 0, requests: 0 };
  function logUsage(provider, usage) {
    if (!usage || !isDev()) return;
    if (usage.input != null) sessionUsage.input += usage.input;
    if (usage.output != null) sessionUsage.output += usage.output;
    if (usage.cached != null) sessionUsage.cached += usage.cached;
    sessionUsage.requests += 1;
    const cached = usage.cached ? ` cached=${usage.cached}` : '';
    const total = ` session in=${sessionUsage.input} out=${sessionUsage.output}${sessionUsage.cached ? ` cached=${sessionUsage.cached}` : ''} (${sessionUsage.requests} request${sessionUsage.requests === 1 ? '' : 's'})`;
    console.info(`[T2D] ${provider} tokens in=${usage.input == null ? '?' : usage.input} out=${usage.output == null ? '?' : usage.output}${cached}${total}`);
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

  /* True when the configured model can receive image parts (vision). Local models need a vision build. */
  function modelSupportsImages(provider, model) {
    const m = String(model || '').toLowerCase();
    if (provider === 'ollama' || provider === 'lmstudio') return /vision|vl|multimodal|image/i.test(m);
    if (provider === 'groq') return /vision|llama-3|llama3/i.test(m);
    if (provider === 'mistral') return /large|medium|pixtral|magistral|vision/i.test(m);
    /* cloud defaults (anthropic / openai / gemini / openrouter / deepseek / xai) are multimodal */
    return true;
  }

  /* ---------- transport ---------- */
  async function transport(provider, url, body, timeout = TIMEOUT_MS) {
    if (companyBlocked(provider)) throw new Error(`Company mode is on: hosted provider "${labelFor(provider)}" is blocked. Only Ollama / LM Studio are allowed — switch provider in AI settings (⚙) or turn Company mode off.`);
    if (window.WebCADAI && window.WebCADAI.transport) return window.WebCADAI.transport(body, provider, url);
    if (isDesktop()) {
      try {
        return await window.__TAURI__.core.invoke('ai_call', { provider, url, body });
      } catch (e) {
        const msg = String((e && e.message) || e);
        /* the Rust side reports a missing key by name; make the message actionable */
        if (/No API key/i.test(msg)) throw new Error(noKeyMessage(provider));
        throw new Error(msg);
      }
    }
    /* browser (testing only): keys in localStorage */
    const key = savedKey(provider);
    if (PROVIDERS[provider].key && !key) throw new Error(noKeyMessage(provider));
    const headers = { 'content-type': 'application/json' };
    if (provider === 'anthropic') Object.assign(headers, { 'x-api-key': key, 'anthropic-version': '2026-10-21', 'anthropic-beta': 'server-side-fallback-2026-07-01,prompt-caching-2024-07-31', 'anthropic-dangerous-direct-browser-access': 'true' });
    else if (provider === 'gemini') headers['x-goog-api-key'] = key;
    else if (key) headers.authorization = 'Bearer ' + key;
    /* a stalled connection must not leave the panel spinning forever */
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeout);
    let r;
    try {
      r = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal: ctrl.signal });
    } catch (e) {
      if (e && e.name === 'AbortError') throw new Error(`The AI service did not answer within ${Math.round(timeout / 1000)} s. Check your connection and try again.`);
      const host = hostOf(url);
      const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
      if (local) throw new Error(`Could not reach the local AI server at ${url} (${(e && e.message) || e}). Is Ollama / LM Studio running? A page served from a web server may also be blocked by the server's CORS setting; the desktop app has no such limit.`);
      throw new Error(`Could not reach ${host} from the browser (${(e && e.message) || e}). Most AI providers block direct calls from a web page (CORS), so use the desktop app, or point Cadora at a local server such as Ollama or LM Studio.`);
    } finally {
      clearTimeout(timer);
    }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const detail = (j.error && (j.error.message || j.error)) || '';
      const why = { 400: `The provider rejected the request (400): check the model name for ${labelFor(provider)} — use its API id (lower-case, hyphens, e.g. gemini-3.8-flash), not the display name — and that its API accepts this request format.`,
        401: 'The API key was rejected (401): it is wrong, expired or revoked.', 402: 'Billing problem (402): add credit in your AI provider\'s console.',
        403: 'Access denied (403): the key works, but this account may not use this model or service. Check billing, workspace/organization permissions, identity verification and country availability in the provider\'s console.',
        404: 'Not found (404): the model name may be retired or wrong. Open AI settings (⚙), pick a suggested model and press Save.', 408: 'The AI service timed out (408).',
        429: 'Rate limited or out of credit (429).' }[r.status] || (r.status >= 500 ? `The AI service had a temporary problem (${r.status}): try again.` : `AI service error ${r.status}.`);
      throw new Error(`${why} ${detail}`.trim());
    }
    return j;
  }
  const cutOff = (r) => r.stop_reason === 'max_tokens' || [r.candidates, r.choices].some((l) => l && l[0] && /^(MAX_TOKENS|length)$/.test(l[0].finishReason || l[0].finish_reason || ''));
  async function complete(opts) {
    const c = config();
    const P = PROVIDERS[c.provider];
    if (!c.model) throw new Error(`Choose a model for ${labelFor(c.provider)} in AI settings (⚙).`);
    if (!c.url) throw new Error(`Enter the server address for ${labelFor(c.provider)} in AI settings (⚙).`);
    if (P.key && !(await hasKey(c.provider))) throw new Error(noKeyMessage(c.provider));
    const { url, body } = build(c.provider, c.model, c.url, opts);
    const res = await transport(c.provider, url, body, opts.timeout);
    logUsage(c.provider, usageOf(c.provider, res));
    if (opts.used) opts.used(billed(c.provider, res));      // also when the answer turns out to be of no use: it is billed all the same
    /* whole: half an answer is of no use */
    if (opts.whole && cutOff(res)) throw new Error('The answer was longer than allowed and was cut off. Try again, or choose another model.');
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
  let instances = 0;
  function settingsHTML() {
    const listId = 'aiModels' + (++instances);
    return `<div class="ai-set">
      <label>Provider <select data-ai="provider">${Object.entries(PROVIDERS).map(([k, p]) => `<option value="${k}">${p.label}</option>`).join('')}</select></label>
      <label>Model <input data-ai="model" spellcheck="false" autocomplete="off" list="${listId}"><datalist id="${listId}"></datalist></label>
      <label data-ai-row="url">Server address <input data-ai="url" spellcheck="false"></label>
      <label data-ai-row="key">API key <input data-ai="key" type="password" placeholder="leave empty to keep the saved key"></label>
      <label data-ai-row="remember"><input type="checkbox" data-ai="remember"> Remember the key on this device (stored unencrypted in the browser)</label>
      <div class="small muted" data-ai="hint"></div>
      <label data-ai-row="company"><input type="checkbox" data-ai="company"> Company mode — local models only (blocks hosted providers)</label>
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
      /* show the model that will actually be used: retired and badly formatted names are replaced */
      const retired = RETIRED_MODELS[prov] || {};
      const wanted = per.model || P.model;
      const migrated = retired[wanted] || wanted;
      const model = normalizeModel(prov, migrated);
      q('model').value = model;
      const list = root.querySelector('datalist');
      if (list) list.innerHTML = (MODEL_SUGGESTIONS[prov] || []).map((m) => `<option value="${m}"></option>`).join('');
      q('url').value = per.url || P.url;
      q('company').checked = !!c.companyMode;
      q('remember').checked = !!c.all.rememberKey;
      root.querySelector('[data-ai-row="url"]').style.display = ['custom', 'ollama', 'lmstudio'].includes(prov) ? '' : 'none';
      root.querySelector('[data-ai-row="key"]').style.display = P.key || prov === 'custom' ? '' : 'none';
      root.querySelector('[data-ai-row="remember"]').style.display = isDesktop() ? 'none' : '';
      const notes = [];
      if (retired[wanted]) notes.push(`${wanted} was retired by the provider — press Save to keep ${model}.`);
      else if (model !== wanted) notes.push(`Model name corrected to ${model}: use the API id, not the name shown in the provider's console.`);
      q('hint').textContent = P.hint + (notes.length ? '  ' + notes.join(' ') : '') + (isDesktop() ? '' : '  (In a browser most providers block direct calls; the desktop app works with all of them. The key is kept for this browser session unless you tick Remember.)');
      showKeyState(prov);
    };
    async function showKeyState(prov) {
      const el = q('keystate');
      if (!PROVIDERS[prov].key && prov !== 'custom') { el.textContent = 'No API key needed.'; el.style.color = ''; return; }
      let has = false;
      try { has = await hasKey(prov); } catch (e) { has = false; }
      el.textContent = has ? 'API key saved ✓' : 'No API key saved for this provider yet — paste it above and press Save.';
      el.style.color = has ? '#3fd36b' : '#f2c66d';
    }
    fill(config().provider);
    q('provider').onchange = () => fill(q('provider').value);
    async function doSave(notify) {
      const prov = q('provider').value, model = normalizeModel(prov, q('model').value), url = q('url').value.trim(), key = q('key').value.trim();
      q('model').value = model;
      saveConfig(prov, model, url);
      setCompanyMode(q('company').checked);
      if (!isDesktop()) setRememberKeys(q('remember').checked);
      try {
        if (isDesktop()) {
          if (['custom', 'ollama', 'lmstudio'].includes(prov) && url) await window.__TAURI__.core.invoke('ai_allow_host', { url });
          if (key) await window.__TAURI__.core.invoke('ai_set_key', { provider: prov, key });
        } else if (key) storeKey(prov, key, !!q('remember').checked);
        q('key').value = '';
        showKeyState(prov);
        if (notify && onSaved) onSaved(`AI settings saved: ${PROVIDERS[prov].label}, model ${model}.${q('company').checked && !COMPANY_LOCAL.includes(prov) ? ' Company mode is ON — this hosted provider will be blocked until you switch to Ollama/LM Studio.' : ''}`);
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

  return { PROVIDERS, config, saveConfig, build, parse, complete, extractJSON, settingsHTML, bindSettings, label, hostOf, transport, hasKey, noKeyMessage, modelSupportsImages, usageOf, billed, isDev, setCompanyMode, companyBlocked, COMPANY_LOCAL, sessionUsage: () => ({ ...sessionUsage }) };
})();
if (typeof window !== 'undefined') window.AIProviders = AIProviders;   // the assistant panel reads it from window
