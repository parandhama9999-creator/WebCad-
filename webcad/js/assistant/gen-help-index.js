// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Generates help-index.json (+ help-index.js for the browser) from the REAL command registry:
 * the `defs`/`aliases` literals in ../commands.js plus direct and Object.assign registrations in
 * the other modules, in the order index.html loads them. Run: node webcad/js/assistant/gen-help-index.js
 * The output is deterministic; CI re-runs this and fails on drift. */
'use strict';
const fs = require('fs');
const path = require('path');

const here = __dirname;
const jsDir = path.join(here, '..');

function unescape(s) {
  return s.replace(/\\'/g, "'").replace(/\\\\/g, '\\');
}

/* Registry modules in the order index.html loads them, so later Object.assign registrations win
   exactly as they do in the browser (e.g. VS is VIEWSECTION, not VSCURRENT). Files that are not
   referenced by the page are appended so nothing is silently skipped. */
function orderedJsFiles() {
  const html = fs.readFileSync(path.join(jsDir, '..', 'index.html'), 'utf8');
  const referenced = [...html.matchAll(/<script src="js\/([^"/]+\.js)"/g)].map((m) => m[1]);
  const all = fs.readdirSync(jsDir).filter((f) => f.endsWith('.js'));
  const known = new Set(all), seen = new Set(), out = [];
  for (const f of referenced) if (known.has(f) && !seen.has(f)) { seen.add(f); out.push(f); }
  for (const f of all) if (!seen.has(f)) out.push(f);
  return out;
}

function optionsFrom(desc) {
  const m = /\(([^)]*)\)/.exec(desc || '');
  if (!m) return [];
  return m[1].split(/[,/]/).map((o) => o.trim()).filter(Boolean);
}

function extractFromCommandsJs() {
  const src = fs.readFileSync(path.join(jsDir, 'commands.js'), 'utf8');
  const defsStart = src.indexOf('const defs = {');
  const aliasesStart = src.indexOf('const aliases = {', defsStart);
  const aliasesEnd = src.indexOf('};', aliasesStart);
  if (defsStart < 0 || aliasesStart < 0 || aliasesEnd < 0) throw new Error('commands.js registry layout not found');
  const defsSrc = src.slice(defsStart, aliasesStart);
  const aliasesSrc = src.slice(aliasesStart, aliasesEnd);

  const entries = new Map();
  const defRe = /(?:'([A-Z0-9-]+)'|"([A-Z0-9-]+)"|([A-Z][A-Z0-9-]*))\s*:\s*\[[A-Za-z0-9_]+,\s*'((?:[^'\\]|\\.)*)'\]/g;
  let m;
  while ((m = defRe.exec(defsSrc))) {
    const name = m[1] || m[2] || m[3], desc = unescape(m[4]);
    entries.set(name, { name, aliases: [], description: desc, options: optionsFrom(desc) });
  }
  /* Aliases are collected separately: a target such as ARRAY is registered later by another
     module, so resolving them here would silently drop it. */
  const aliases = [];
  const aliasRe = /(?:'([A-Z0-9-]+)'|"([A-Z0-9-]+)"|([A-Z][A-Z0-9-]*))\s*:\s*'(-?[A-Z0-9][A-Z0-9-]*)'/g;
  while ((m = aliasRe.exec(aliasesSrc))) aliases.push([m[1] || m[2] || m[3], m[4]]);
  return { entries, aliases };
}

/* Skip a quoted string starting at i (which is the opening quote) and return the index after it. */
function skipString(src, i) {
  const q = src[i];
  for (i++; i < src.length; i++) {
    if (src[i] === '\\') { i++; continue; }
    if (src[i] === q) return i + 1;
  }
  return i;
}
/* Index of the bracket that closes the one at openIdx, ignoring strings and comments. */
function findClose(src, openIdx, open, close) {
  let depth = 0;
  for (let i = openIdx; i < src.length; i++) {
    const ch = src[i];
    if (ch === "'" || ch === '"' || ch === '`') { i = skipString(src, i) - 1; continue; }
    if (ch === '/' && src[i + 1] === '/') { i = src.indexOf('\n', i); if (i < 0) return -1; continue; }
    if (ch === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i + 2); if (i < 0) return -1; i++; continue; }
    if (ch === open) depth++;
    else if (ch === close) { depth--; if (depth === 0) return i; }
  }
  return -1;
}
/* Description is the last string literal of the registration array: [fn, 'description']. */
function lastString(s) {
  let out = null;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === "'" || ch === '"') {
      let j = i + 1, val = '';
      for (; j < s.length; j++) {
        if (s[j] === '\\') { val += s[j] + (s[j + 1] || ''); j++; continue; }
        if (s[j] === ch) break;
        val += s[j];
      }
      out = unescape(val);
      i = j;
    } else if (ch === '/' && s[i + 1] === '/') { i = s.indexOf('\n', i); if (i < 0) break; }
    else if (ch === '/' && s[i + 1] === '*') { i = s.indexOf('*/', i + 2); if (i < 0) break; i++; }
  }
  return out;
}
function addEntry(entries, name, arrText) {
  if (!/^-?[A-Z0-9][A-Z0-9-]*$/.test(name) || entries.has(name)) return;
  const desc = lastString(arrText);
  if (desc == null) return;
  entries.set(name, { name, aliases: [], description: desc, options: optionsFrom(desc) });
}
/* Scan one `Object.assign(Commands.defs, { ... })` (or `Object.assign(D, { ... })`) block. */
function scanAssignedObject(src, start, entries) {
  const end = findClose(src, start, '{', '}');
  if (end < 0) return;
  const block = src.slice(start + 1, end);
  let brace = 0, brack = 0, paren = 0;
  for (let i = 0; i < block.length; i++) {
    const ch = block[i];
    /* Try a key first, so quoted keys such as '-PARAMETERS' and '3DARRAY' are not skipped as strings. */
    if (brace === 0 && brack === 0 && paren === 0) {
      const m = /^(?:'(-?[A-Z0-9][A-Z0-9-]*)'|"(-?[A-Z0-9][A-Z0-9-]*)"|(-?[A-Z0-9][A-Z0-9-]*))\s*:\s*\[/.exec(block.slice(i));
      if (m) {
        const arrOpen = i + m[0].length - 1;
        const arrEnd = findClose(block, arrOpen, '[', ']');
        if (arrEnd > 0) {
          addEntry(entries, m[1] || m[2] || m[3], block.slice(arrOpen + 1, arrEnd));
          i = arrEnd;
          continue;
        }
      }
    }
    if (ch === "'" || ch === '"' || ch === '`') { i = skipString(block, i) - 1; continue; }
    if (ch === '/' && block[i + 1] === '/') { i = block.indexOf('\n', i); if (i < 0) break; continue; }
    if (ch === '/' && block[i + 1] === '*') { i = block.indexOf('*/', i + 2); if (i < 0) break; i++; continue; }
    if (ch === '{') brace++;
    else if (ch === '}') brace--;
    else if (ch === '[') brack++;
    else if (ch === ']') brack--;
    else if (ch === '(') paren++;
    else if (ch === ')') paren--;
  }
}
function extractRegistrations(entries) {
  /* REG().defs is plugins.js's handle on the same live registry. */
  const assignRe = /Object\.assign\(\s*((?:Commands|REG\(\))\.defs|D)\s*,\s*\{/g;
  const directRe = /(?:(?:Commands|REG\(\))\.defs\s*\.\s*([A-Z][A-Z0-9-]*)|(?:Commands|REG\(\))\.defs\s*\[\s*['"](-?[A-Z0-9][A-Z0-9-]*)['"]\s*\]|\bD\s*\.\s*([A-Z][A-Z0-9-]*))\s*=\s*\[/g;
  for (const file of orderedJsFiles()) {
    if (file === 'commands.js') continue;
    const src = fs.readFileSync(path.join(jsDir, file), 'utf8');
    const usesD = /\bD\s*=\s*Commands\.defs\b/.test(src);
    let m;
    assignRe.lastIndex = 0;
    while ((m = assignRe.exec(src))) {
      if (m[1] === 'D' && !usesD) continue;
      scanAssignedObject(src, m.index + m[0].length - 1, entries);
    }
    directRe.lastIndex = 0;
    while ((m = directRe.exec(src))) {
      const name = m[1] || m[2] || m[3];
      if (!name || (!usesD && m[3])) continue;
      const open = m.index + m[0].length - 1;
      const end = findClose(src, open, '[', ']');
      if (end > 0) addEntry(entries, name, src.slice(open + 1, end));
    }
  }
}

/* Scan one Object.assign(Commands.aliases, { ALIAS: 'TARGET', ... }) block. */
function scanAssignedAliases(src, start, aliases) {
  const end = findClose(src, start, '{', '}');
  if (end < 0) return;
  const block = src.slice(start + 1, end);
  let brace = 0, brack = 0, paren = 0;
  for (let i = 0; i < block.length; i++) {
    const ch = block[i];
    if (brace === 0 && brack === 0 && paren === 0) {
      const m = /^(?:'(-?[A-Z0-9][A-Z0-9-]*)'|"(-?[A-Z0-9][A-Z0-9-]*)"|(-?[A-Z0-9][A-Z0-9-]*))\s*:\s*'(-?[A-Z0-9][A-Z0-9-]*)'/.exec(block.slice(i));
      if (m) {
        aliases.push([m[1] || m[2] || m[3], m[4]]);
        i += m[0].length - 1;
        continue;
      }
    }
    if (ch === "'" || ch === '"' || ch === '`') { i = skipString(block, i) - 1; continue; }
    if (ch === '/' && block[i + 1] === '/') { i = block.indexOf('\n', i); if (i < 0) break; continue; }
    if (ch === '/' && block[i + 1] === '*') { i = block.indexOf('*/', i + 2); if (i < 0) break; i++; continue; }
    if (ch === '{') brace++;
    else if (ch === '}') brace--;
    else if (ch === '[') brack++;
    else if (ch === ']') brack--;
    else if (ch === '(') paren++;
    else if (ch === ')') paren--;
  }
}
function extractAliasRegistrations(aliases, removed) {
  const assignRe = /Object\.assign\(\s*(Commands\.aliases|A)\s*,\s*\{/g;
  const directRe = /(?:Commands\.aliases\s*\.\s*([A-Z][A-Z0-9-]*)|Commands\.aliases\s*\[\s*['"](-?[A-Z0-9][A-Z0-9-]*)['"]\s*\]|\bA\s*\.\s*([A-Z][A-Z0-9-]*))\s*=\s*'(-?[A-Z0-9][A-Z0-9-]*)'/g;
  const deleteRe = /delete\s+Commands\.aliases\s*(?:\.\s*([A-Z][A-Z0-9-]*)|\[\s*['"](-?[A-Z0-9][A-Z0-9-]*)['"]\s*\])/g;
  for (const file of orderedJsFiles()) {
    if (file === 'commands.js') continue;
    const src = fs.readFileSync(path.join(jsDir, file), 'utf8');
    const usesA = /\bA\s*=\s*Commands\.aliases\b/.test(src);
    let m;
    assignRe.lastIndex = 0;
    while ((m = assignRe.exec(src))) {
      if (m[1] === 'A' && !usesA) continue;
      scanAssignedAliases(src, m.index + m[0].length - 1, aliases);
    }
    directRe.lastIndex = 0;
    while ((m = directRe.exec(src))) {
      const alias = m[1] || m[2] || m[3];
      if (!alias || (!usesA && m[3])) continue;
      aliases.push([alias, m[4]]);
    }
    deleteRe.lastIndex = 0;
    while ((m = deleteRe.exec(src))) removed.add(m[1] || m[2]);
  }
}

function build() {
  const { entries, aliases } = extractFromCommandsJs();
  extractRegistrations(entries);
  /* Commands registered in a loop (constraints, views, visual styles, fastener groups, text looks, ...) have no name to read in the source.
     help-extra.json lists them; tests/browser/repaired-commands.test.js compares the index with the commands of the running app. */
  for (const [name, desc] of Object.entries(JSON.parse(fs.readFileSync(path.join(here, 'help-extra.json'), 'utf8')))) if (!entries.has(name)) entries.set(name, { name, aliases: [], description: desc, options: optionsFrom(desc) });
  const removed = new Set();
  extractAliasRegistrations(aliases, removed);
  /* Apply aliases only after every definition is known, so aliases such as AR -> ARRAY (defined
     in arrays.js) are not lost. Later registrations win, matching Object.assign order. */
  for (const [alias, target] of aliases) {
    const entry = entries.get(target);
    if (!entry || removed.has(alias)) continue;
    for (const e of entries.values()) {
      const i = e.aliases.indexOf(alias);
      if (i >= 0) e.aliases.splice(i, 1);
    }
    if (!entry.aliases.includes(alias)) entry.aliases.push(alias);
  }
  const list = [...entries.values()].sort((a, b) => a.name.localeCompare(b.name));
  for (const e of list) e.aliases.sort();
  return list;
}

if (require.main === module) {
  const list = build();
  const jsonPath = path.join(here, 'help-index.json');
  const jsPath = path.join(here, 'help-index.js');
  fs.writeFileSync(jsonPath, JSON.stringify(list, null, 2) + '\n');
  fs.writeFileSync(jsPath, `// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.\n/* GENERATED by gen-help-index.js from the command registry in ../commands.js — do not edit. */\nglobalThis.WebCADHelpIndex = ${JSON.stringify(list)};\n`);
  console.log(`help-index: ${list.length} commands -> ${path.basename(jsonPath)}, ${path.basename(jsPath)}`);
}

module.exports = { build };
