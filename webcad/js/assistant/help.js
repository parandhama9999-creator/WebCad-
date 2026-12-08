// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
/* WebCAD Assistant — local docs lookup over the generated help index.
 * The index (help-index.json / .js) is generated from the real command registry by
 * gen-help-index.js — never hand-written. Search returns the top 3 only. */
'use strict';

(() => {
  /* Common English words carry no command meaning and, once the index covers every command,
     could otherwise make a nonsense question look like a real hit (e.g. "do" matching alias DO). */
  const STOPWORDS = new Set(['a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'can', 'do', 'does', 'for', 'from', 'how', 'i', 'if', 'in', 'is', 'it', 'me', 'my', 'of', 'on', 'or', 'the', 'to', 'what', 'when', 'where', 'which', 'why', 'with']);
  function tokenize(s) {
    return [...new Set(String(s || '').toLowerCase().match(/[a-z0-9]+/g) || [])].filter((t) => t.length > 1 && !STOPWORDS.has(t));
  }

  function score(entry, tokens, queryUpper) {
    const name = String(entry.name || '').toUpperCase();
    let sc = 0;
    if (queryUpper && name === queryUpper) sc += 20;
    for (const t of tokens) {
      const tu = t.toUpperCase();
      if (name === tu) sc += 10;
      else if ((entry.aliases || []).some((a) => String(a).toUpperCase() === tu)) sc += 8;
      else if (t.length >= 3 && (name.startsWith(tu) || tu.startsWith(name))) sc += 4;
      if (String(entry.description || '').toLowerCase().includes(t)) sc += 2;
      if ((entry.options || []).some((o) => String(o).toLowerCase().includes(t))) sc += 1;
    }
    return sc;
  }

  /* index: [{name, aliases, description, options}] -> top 3 [{entry, score}] */
  function search(query, index) {
    const list = index || [];
    const tokens = tokenize(query);
    if (!tokens.length || !list.length) return [];
    const q = String(query || '').trim().toUpperCase();
    return list
      .map((entry) => ({ entry, score: score(entry, tokens, q) }))
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score || a.entry.name.localeCompare(b.entry.name))
      .slice(0, 3);
  }

  function confident(hits) {
    if (!hits || !hits.length) return false;
    const top = hits[0].score, second = hits[1] ? hits[1].score : 0;
    return top >= 8 && top > second;
  }

  function formatEntry(entry) {
    if (!entry) return '';
    const al = (entry.aliases || []).length ? ` (${entry.aliases.join(', ')})` : '';
    const opt = (entry.options || []).length ? ` Options: ${entry.options.join(', ')}.` : '';
    return `${entry.name}${al} — ${entry.description || ''}${opt}`;
  }

  /* Browser: the generated help-index.js sets globalThis.WebCADHelpIndex.
   * Node: require the generated JSON (resolved lazily so browser load never touches require). */
  function defaultIndex() {
    if (typeof globalThis !== 'undefined' && Array.isArray(globalThis.WebCADHelpIndex)) return globalThis.WebCADHelpIndex;
    try {
      if (typeof require === 'function') return require('./help-index.json');
    } catch (e) { /* not generated yet */ }
    return [];
  }

  const api = { search, confident, formatEntry, defaultIndex, tokenize };
  const g = typeof window !== 'undefined' ? window : globalThis;
  g.WebCADAssistantHelp = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
