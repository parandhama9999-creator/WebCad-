// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
/* WebCAD Assistant — BOM: count block inserts (and fasteners) by name + attributes. No LLM.
 * Pure over plain entities: inserts are {type:'insert', name, attribs:{...}}.
 * Fasteners are recognised by block name (SCREW-..., NUT-..., WASHER-...) or thread attributes. */
'use strict';

(() => {
  const FASTENER_RE = /\b(SCREW|SCREWS|BOLT|BOLTS|NUT|NUTS|WASHER|STUD|RIVET|PIN|ANCHOR|INSERT|THREADED|COILINS|KEYINS)\b/i;
  const FASTENER_ATTR_RE = /thread|nominal|fastener|drive|screw/i;

  function isFastener(e) {
    if (!e || e.type !== 'insert') return false;
    if (FASTENER_RE.test(String(e.name || ''))) return true;
    const at = e.attribs || {};
    for (const k of Object.keys(at)) {
      if (FASTENER_ATTR_RE.test(k)) return true;
      if (/^M\d+(\.\d+)?(x\d+)?$/i.test(String(at[k]).trim())) return true; // e.g. "M10", "M6x1"
    }
    return false;
  }

  /* entities -> {rows: [{name, kind:'fastener'|'block', count, attribs}], total} */
  function computeBom(entities) {
    const byName = new Map();
    let total = 0;
    for (const e of entities || []) {
      if (!e || e.type !== 'insert' || !e.name) continue;
      total++;
      let row = byName.get(e.name);
      if (!row) {
        row = { name: e.name, kind: isFastener(e) ? 'fastener' : 'block', count: 0, attribs: {} };
        byName.set(e.name, row);
      }
      row.count++;
      const at = e.attribs || {};
      for (const k of Object.keys(at)) {
        const v = String(at[k]);
        const cur = row.attribs[k];
        if (cur == null) row.attribs[k] = v;
        else if (cur !== v && !cur.split('; ').includes(v)) row.attribs[k] = `${cur}; ${v}`;
      }
      if (row.kind !== 'fastener' && isFastener(e)) row.kind = 'fastener';
    }
    const rows = [...byName.values()].sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'fastener' ? -1 : 1));
    return { rows, total };
  }

  function csvEscape(v) {
    const s = String(v == null ? '' : v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }

  function toCSV(rows) {
    const lines = ['Name,Kind,Count,Attributes'];
    for (const r of rows || []) {
      const at = Object.keys(r.attribs || {}).sort().map((k) => `${k}=${r.attribs[k]}`).join('; ');
      lines.push([csvEscape(r.name), r.kind, r.count, csvEscape(at)].join(','));
    }
    return lines.join('\r\n') + '\r\n';
  }

  const api = { computeBom, toCSV, isFastener };
  const g = typeof window !== 'undefined' ? window : globalThis;
  g.WebCADAssistantBom = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
