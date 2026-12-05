// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
/* WebCAD Assistant — error help: known command/import errors mapped to one-line fixes.
 * Patterns are the messages WebCAD actually logs (app.js command engine / file IO).
 * Pure and local; the router sends only {command, error} to the LLM for unknown errors. */
'use strict';

(() => {
  const TABLE = [
    { re: /unknown command/i, fix: 'Check the spelling — commands are case-insensitive; press F1 or type HELP for the list.' },
    { re: /point or option keyword required/i, fix: 'Click to specify a point, or type a highlighted option keyword (shown in the prompt), then continue.' },
    { re: /requires a numeric value/i, fix: 'Type a number (or a distance) where the prompt asks for a value.' },
    { re: /select objects, type ALL/i, fix: 'Click objects to select them, type ALL for everything, or press Enter to finish.' },
    { re: /invalid option keyword/i, fix: 'Type one of the option keywords shown in the current prompt, spelled exactly as shown.' },
    { re: /no object at that point|pick an object on screen/i, fix: 'Click directly on an object, or type its coordinates (x,y).' },
    { re: /invalid or duplicate layer name/i, fix: 'Use a fresh layer name without < > / \\ " : ; ? * | = ` , characters.' },
    { re: /layer 0 cannot be deleted/i, fix: 'Layer 0 is permanent — delete other layers instead, or just turn it off.' },
    { re: /contains objects and cannot be deleted/i, fix: 'Move or erase the objects on that layer first (LAYISO isolates them), then delete the layer.' },
    { re: /current layer cannot be deleted/i, fix: 'Make another layer current first (CLAYER), then delete this one.' },
    { re: /invalid block name/i, fix: 'Block names of 1–255 chars are allowed, without < > / \\ " : ; ? * | = ` , and not starting with *.' },
    { re: /block cannot contain a reference to itself/i, fix: 'Remove the nested insert of the same block from its definition, then redefine it.' },
    { re: /dwg files open in the webcad desktop app/i, fix: 'Open DWG/DXF in the desktop app, or convert with the free ODA File Converter to DXF first.' },
    { re: /could not (open|read) (the )?file/i, fix: 'Check the file exists and is not locked by another program; try reopening it from the desktop app.' },
    { re: /could not (write|save)/i, fix: 'The folder may be read-only or the file locked — save to a different folder/name.' },
    { re: /no api key/i, fix: 'Open AI settings (⚙), paste the provider API key and press Save (local Ollama/LM Studio need no key).' },
    { re: /timed out|did not answer within/i, fix: 'The AI service is slow or unreachable — check the connection/server address, then retry.' },
    { re: /company mode/i, fix: 'Company mode allows only local Ollama/LM Studio — switch provider in AI settings (⚙) or turn Company mode off.' },
  ];

  function matchError(text) {
    const s = String(text || '');
    for (const e of TABLE) if (e.re.test(s)) return e.fix;
    return null;
  }

  /* Best-effort command name from an error message or a failure report. */
  function extractCommand(text) {
    const s = String(text || '');
    let m = /unknown command\s+"([A-Za-z0-9_]+)"/i.exec(s);
    if (m) return m[1].toUpperCase();
    m = /\b(?:command|in)\s+([A-Z][A-Z0-9]{1,11})\b/.exec(s);
    if (m && !/^(THE|AND|FOR|A|AN)$/.test(m[1])) return m[1];
    m = /^\s*"?([A-Za-z][A-Za-z0-9]{1,11})\b/.exec(s);
    if (m) {
      const w = m[1].toUpperCase();
      if (!/^(ERROR|WHY|THE|I|IT|DRAWING|COMMAND|FAILED|COULD)$/.test(w)) return w;
    }
    return '';
  }

  function looksLikeError(text) {
    const s = String(text || '');
    return /unknown command|error|failed|failure|why did|didn'?t work|doesn'?t work|not working|could not|cannot|invalid|no object at/i.test(s);
  }

  const api = { matchError, extractCommand, looksLikeError, TABLE };
  const g = typeof window !== 'undefined' ? window : globalThis;
  g.WebCADAssistantErrors = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
