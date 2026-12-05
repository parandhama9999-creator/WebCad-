// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
/* WebCAD Assistant — Text-to-Script guard.
 * The LLM may only output cad.* scripts using the existing Automation API (makeCad in automation.js).
 * validateScript strips strings/comments, then rejects anything outside that API:
 * bare function calls, non-cad/Math member calls, forbidden globals, prototype tricks. */
'use strict';

(() => {
  /* cad.* methods that exist in WebCADAutomation.makeCad() — keep in sync with automation.js. */
  const CAD_METHODS = ['line', 'circle', 'arc', 'rect', 'pline', 'polygon', 'text', 'mtext', 'dim', 'hatch', 'insert', 'add',
    'part', 'part3d', 'box', 'cylinder', 'sphere', 'extrude', 'revolve', 'boolean', 'view',
    'layer', 'entities', 'count', 'erase', 'move', 'copy', 'rotate', 'scale', 'set', 'select',
    'cmd', 'script', 'zoom', 'log', 'rad', 'deg'];
  const FORBIDDEN = ['require', 'import', 'export', 'eval', 'Function', 'process', 'window', 'document', 'globalThis',
    'localStorage', 'sessionStorage', 'fetch', 'XMLHttpRequest', 'WebSocket', 'setTimeout', 'setInterval', 'alert'];
  const KEYWORDS = new Set(['if', 'for', 'while', 'switch', 'catch', 'function', 'return', 'new', 'typeof', 'void', 'delete', 'in', 'of', 'instanceof', 'else', 'do', 'yield', 'await', 'async']);

  function stripStrings(code) {
    let out = '', i = 0;
    const s = String(code || '');
    while (i < s.length) {
      const c = s[i];
      if (c === '/' && s[i + 1] === '/') { while (i < s.length && s[i] !== '\n') i++; out += ' '; }
      else if (c === '/' && s[i + 1] === '*') { i += 2; while (i < s.length && !(s[i] === '*' && s[i + 1] === '/')) i++; i += 2; out += ' '; }
      else if (c === '"' || c === "'" || c === '`') {
        const q = c; i++;
        while (i < s.length && s[i] !== q) { if (s[i] === '\\') i++; i++; }
        i++; out += '""';
      } else { out += c; i++; }
    }
    return out;
  }

  function validateScript(code) {
    const problems = [];
    const bad = (p) => { if (!problems.includes(p)) problems.push(p); };
    const src = String(code || '');
    if (!src.trim()) return { ok: false, problems: ['empty script'] };
    const stripped = stripStrings(src);

    for (const w of FORBIDDEN) {
      if (new RegExp(`\\b${w}\\b`).test(stripped)) bad(`uses forbidden ${w}`);
    }
    if (/\.(constructor|__proto__|prototype)\b/.test(stripped)) bad('prototype/constructor access is not allowed');
    if (/\bcad\.[A-Za-z_$][\w$]*\s*=(?![=>])/.test(stripped)) bad('assigning to cad.* methods is not allowed');

    const allowed = new Set(CAD_METHODS);
    let m;
    const memberRe = /([A-Za-z_$][\w$]*)\.([A-Za-z_$][\w$]*)\s*\(/g;
    while ((m = memberRe.exec(stripped))) {
      const root = m[1], method = m[2];
      if (root === 'cad') { if (!allowed.has(method)) bad(`cad.${method}() is not part of the cad.* API`); }
      else if (root === 'Math') { /* allowed */ }
      else if (root === 'console' && method === 'log') { /* allowed */ }
      else bad(`${root}.${method}() is outside the cad.* API`);
    }
    const bareRe = /(^|[^\w$.])([A-Za-z_$][\w$]*)\s*\(/g;
    while ((m = bareRe.exec(stripped))) {
      const fn = m[2];
      if (KEYWORDS.has(fn)) continue;
      bad(`bare call ${fn}() is outside the cad.* API (use cad.*)`);
    }
    return { ok: problems.length === 0, problems };
  }

  const api = { validateScript, CAD_METHODS };
  const g = typeof window !== 'undefined' ? window : globalThis;
  g.WebCADAssistantScript = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
