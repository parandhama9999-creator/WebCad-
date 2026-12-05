// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
/* WebCAD Assistant — one compact line of drawing context.
 * Sent to the model ONLY when the user's message refers to the drawing
 * ("this", "selected", "why didn't it work", ...). Pure formatter + a browser gatherer. */
'use strict';

(() => {
  const REFERS_RE = /\b(this|that|these|those|it|selected|selection|them|existing|previous|drawing|model|layer|object|entity|view|here)\b|why didn'?t|why did|what happened|fix (it|this|that)\b/i;

  function refers(text) {
    return REFERS_RE.test(String(text || ''));
  }

  /* s: {cmd, units, layer, selCount, selTypes: {type:n}, lastError} */
  function buildLine(s) {
    const parts = [];
    parts.push(`cmd=${s.cmd || 'idle'}`);
    parts.push(`units=${s.units || 'mm'}`);
    parts.push(`layer=${s.layer || '0'}`);
    const types = s.selTypes || {};
    const names = Object.keys(types).filter((k) => types[k] > 0);
    parts.push(`sel=${s.selCount || 0}${names.length ? ` (${names.map((k) => `${k}×${types[k]}`).join(',')})` : ''}`);
    if (s.lastError) parts.push(`err="${String(s.lastError).replace(/"/g, "'").slice(0, 80)}"`);
    return parts.join(' ');
  }

  /* last command/import error seen by the assistant panel (set via noteError) */
  let lastErr = '';
  function noteError(t) { lastErr = t ? String(t).slice(0, 200) : ''; }
  function lastError() { return lastErr; }

  /* Browser gatherer — uses only existing WebCAD accessors:
   * window.WebCAD {doc, selection, busy, prompt}, api.allEntities(), api.currentLayer() via doc. */
  function gather() {
    let cmd = 'idle', units = 'mm', layer = '0', selCount = 0;
    const selTypes = {};
    try {
      const W = (typeof window !== 'undefined' && window.WebCAD) || null;
      if (W) {
        const doc = W.doc || {};
        if (W.busy) cmd = String(W.prompt || 'running').slice(0, 40) || 'running';
        units = doc.units || 'mm';
        layer = doc.currentLayer || '0';
        const ids = W.selection ? [...W.selection] : [];
        selCount = ids.length;
        if (ids.length && W.api && W.api.allEntities) {
          const byId = new Map(W.api.allEntities().map((e) => [e.id, e]));
          for (const id of ids) { const e = byId.get(id); if (e) selTypes[e.type] = (selTypes[e.type] || 0) + 1; }
        }
      }
    } catch (e) { /* context is best-effort */ }
    return buildLine({ cmd, units, layer, selCount, selTypes, lastError: lastErr });
  }

  const api = { refers, buildLine, gather, noteError, lastError };
  const g = typeof window !== 'undefined' ? window : globalThis;
  g.WebCADAssistantContext = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
