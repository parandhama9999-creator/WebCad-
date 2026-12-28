// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Regression checks for the robustness fixes in the bug audit (B1, B2, B4, B5, B7-B13).
 * app.js needs a browser DOM, so these inspect the shipped source for the required contracts.
 * Run with: node webcad/tests/app-robustness.test.js */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const jsDir = path.join(__dirname, '..', 'js');
const read = (rel) => fs.readFileSync(path.join(jsDir, rel), 'utf8');
const app = read('app.js');
const ai = read('ai_providers.js');

function bodyOf(source, signature) {
  const start = source.indexOf(signature);
  assert.ok(start >= 0, `missing ${signature}`);
  const brace = source.indexOf('{', start);
  let depth = 0;
  for (let i = brace; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}') {
      depth--;
      if (depth === 0) return source.slice(brace, i + 1);
    }
  }
  throw new Error(`unbalanced braces after ${signature}`);
}

let checks = 0;
function ok(name, cond) {
  checks++;
  assert.ok(cond, name);
}

/* B1 — autosave must report storage failures, defer the drawing write, and flush before unload. */
{
  const autosave = bodyOf(app, 'function autosave(');
  ok('autosave keeps settings synchronous', /localStorage\.setItem\(STORE_SET, JSON\.stringify\(S\)\)/.test(autosave));
  ok('autosave debounces the drawing write', /setTimeout\(flushAutosave, 300\)/.test(autosave));
  ok('autosave reuses the serialized copy', /pendingDoc = serialized \|\| serialize\(\)/.test(autosave));

  const flush = bodyOf(app, 'function flushAutosave(');
  ok('flush writes the pending drawing', /localStorage\.setItem\(STORE_DOC, json\)/.test(flush));
  ok('flush clears the debounce timer', /clearTimeout\(autosaveTimer\)/.test(flush));
  ok('flush skips WebView localStorage doc write in desktop mode', /window\.WebCADDesktop[\s\S]{0,160}localStorage\.removeItem\(STORE_DOC\)/.test(flush));
  ok('flush spills large browser drawings over to IndexedDB', /idbDocPut\(json\)/.test(flush));

  ok('quota errors are recognised', /QuotaExceededError/.test(app));
  ok('storage failure is surfaced in the status bar', /autosave-warn/.test(app));
  ok('beforeunload flushes autosave', /addEventListener\('beforeunload'[\s\S]{0,200}flushAutosave\(\)/.test(app));
  ok('pagehide flushes autosave', /addEventListener\('pagehide', flushAutosave\)/.test(app));
  ok('hidden tabs flush autosave', /visibilitychange[\s\S]{0,160}flushAutosave\(\)/.test(app));
  ok('unload warns only when autosave failed', /if \(modified && !autosaveOk\)/.test(app));
}

/* B2 — a DXF/DWG export is a copy; only a real save clears the modified flag. */
{
  const exportNames = [...app.matchAll(/function (export[A-Za-z0-9_]*)\(/g)].map((m) => m[1]);
  ok('export helpers exist', exportNames.length >= 3);
  for (const name of exportNames) {
    const body = bodyOf(app, `function ${name}(`);
    ok(`${name} keeps the modified flag`, !/setModified\(false\)/.test(body));
  }
  ok('exportDXF no longer clears modified', !/function exportDXF\(\)[^\n]*setModified\(false\)/.test(app));
}

/* B4 — undo keeps many steps in little memory: every older state is a difference, the list is limited in steps and in size. */
{
  const w = {}; new Function('window', read('history.js'))(w); const U = w.UndoList;
  const state = (n, k) => JSON.stringify({ entities: Array.from({ length: n }, (_, i) => ({ id: i, type: 'line', x1: i, y1: i % 7 === k % 7 ? k : 0, x2: i * 2, y2: 5, layer: '0' })), pic: 'data:' + 'QUJD'.repeat(2000), note: 'step ' + k });
  const all = Array.from({ length: 60 }, (_, k) => state(300 + (k % 5) * 3, k)), list = []; for (const s of all) U.push(list, s);
  ok('older states are kept as differences', U.size(list) < all.reduce((n, s) => n + s.length, 0) / 3);
  ok('every state is there, whole', JSON.stringify([...U.states(list)]) === JSON.stringify([...all].reverse()));
  const copy = list.slice(); let same = true; for (let i = all.length - 1; i >= 0; i--) same = same && U.take(copy) === all[i]; ok('undo step by step gives every state back', same && U.take(copy) === undefined);
  const few = list.slice(); U.trim(few, 20, 1e9); ok('at most so many steps, the newest stay', few.length === 20 && U.take(few) === all[59] && U.take(few) === all[58]);
  const small = list.slice(), left = U.trim(small, 200, 20000); ok('at most so much memory, the newest state always stays', left <= 20000 + all[59].length && left === U.size(small) && U.take(small) === all[59]);
  const views = []; U.push(views, all[0]); views.push({ view: 1, length: 0 }); U.push(views, all[1]); ok('views between the states stay where they are', U.take(views) === all[1] && views[views.length - 1].view === 1 && U.take(views) === all[0]);
  ok('the app uses the list with both limits', /UndoList\.push\(undoStack/.test(app) && /UndoList\.trim\(/.test(app) && /UNDO_MAX_CHARS/.test(app));
}

/* B5 — recordChange serializes at most twice and passes the result to autosave. */
{
  const rec = bodyOf(app, 'function recordChange(');
  ok('recordChange reuses the comparison string', /const next = serialize\(\)/.test(rec));
  ok('recordChange passes the string to autosave', /autosave\(next\)/.test(rec));
  ok('recordChange serializes at most twice', (rec.match(/serialize\(/g) || []).length <= 2);
}

/* B6 — aliases may point at IMMEDIATE commands such as DDIM -> DIMSTYLE. */
{
  const start = bodyOf(app, 'function startCommand(');
  ok('aliases are resolved before definition lookup', /const full = Commands\.aliases\[name\] \|\| name;/.test(start));
  ok('dispatch checks IMMEDIATE for alias targets', /if \(IMMEDIATE\[full\]\)/.test(start));
}

/* B7 — browser AI keys are session-only unless the user explicitly opts in. */
{
  ok('key storage has a session default', /const keep = remember \? localStorage : sessionStorage/.test(ai));
  ok('keys are read from sessionStorage first', /sessionStorage\.getItem\(n\)/.test(ai));
  ok('legacy local keys are migrated', /sessionStorage\.setItem\(n, v\); localStorage\.removeItem\(n\)/.test(ai));
  ok('remember opt-in exists in settings', /rememberKey/.test(ai) && /data-ai="remember"/.test(ai));
  ok('saving a key goes through storeKey', /storeKey\(prov, key, !!q\('remember'\)\.checked\)/.test(ai));
  ok('no direct AI key write to localStorage', !/localStorage\.setItem\('webcad\.ai\.key\./.test(ai));
}

/* B8 — unbounded arrays must not be spread into Math.max/Math.min. */
{
  const jsFiles = fs.readdirSync(jsDir).filter((f) => f.endsWith('.js'));
  const forbidden = [
    'Math.max(...verts.map', 'Math.min(...v.offs)', 'Math.max(...v.offs)',
    'Math.max(...made.map', 'Math.min(...boxes.map', 'Math.max(...boxes.map',
    'Math.max(...sets.map', 'Math.min(...a.map(num))', 'Math.max(...a.map(num))',
    'Math.max(...ds)', 'Math.min(...ds)', 'Math.min(...ls.map',
    'Math.max(...ts.filter', 'Math.min(...ts.filter', 'Math.max(...ss.filter',
    'Math.min(...ss.filter', 'Math.max(0, ...r.map', 'Math.max(0, ...rn.map',
    'Math.max(...profile.map', 'Math.max(...s.map((q)', 'Math.max(1, ...es.map',
  ];
  const hits = [];
  for (const file of jsFiles) {
    const src = fs.readFileSync(path.join(jsDir, file), 'utf8');
    for (const frag of forbidden) if (src.includes(frag)) hits.push(`${file}: ${frag}`);
  }
  ok(`no unbounded Math spread sites (${hits.join(', ')})`, hits.length === 0);
}

/* B9 — closing a background tab must not reload the active drawing. */
{
  const close = bodyOf(app, 'async function closeTab(');
  ok('background close only redraws the tab strip', /if \(i === activeTab \|\| n !== activeTab\) showTab\(n\); else renderFileTabs\(\);/.test(close));
}

/* B10 — loadDWG handles a rejected arrayBuffer read. */
{
  const load = bodyOf(app, 'function loadDWG(');
  ok('loadDWG catches read errors', /\.catch\(/.test(load) && /Could not read/.test(load));
}

/* B11 — imported JSON is shape-checked for XATTACH and INSERTFILE. */
{
  for (const signature of ['function attachFrom(', 'function insertBlockFromFile(']) {
    const body = bodyOf(app, signature);
    ok(`${signature} validates entities`, /Array\.isArray\(src\.entities\)/.test(body));
    ok(`${signature} validates blocks`, /Array\.isArray\(src\.blocks\)/.test(body));
  }
  ok('attach validates block entity arrays', /Array\.isArray\(def\.ents\)/.test(bodyOf(app, 'function attachFrom(')));
  ok('insert validates block entity arrays', /Array\.isArray\(def\.ents\)/.test(bodyOf(app, 'function insertBlockFromFile(')));
}

/* B12 — unexpected errors and rejected promises reach the command history. */
{
  ok('window error handler installed', /addEventListener\('error'/.test(app));
  ok('unhandled rejection handler installed', /addEventListener\('unhandledrejection'/.test(app));
  ok('errors are reported once', /function reportUnexpected\(/.test(app) && /lastErrorText/.test(app));
}

/* B13 — normalizeDoc validates layouts and their entity lists. */
{
  const norm = bodyOf(app, 'function normalizeDoc(');
  ok('entities are validated', /Array\.isArray\(d\.entities\)/.test(norm) && /d\.entities = keepValid\(d\.entities\)/.test(norm) && /e && typeof e === 'object' && entityValid\(e\)/.test(app));
  ok('block definitions are validated', /delete d\.blocks\[name\]/.test(norm));
  ok('layouts are validated', /filter\(\(L\) => L && typeof L === 'object'\)/.test(norm));
  ok('layout entities are validated', /Array\.isArray\(L\.ents\)/.test(norm));
  ok('empty layouts fall back to defaults', /if \(!d\.layouts\.length\) d\.layouts = \[newLayout\('Layout1'\), newLayout\('Layout2'\)\]/.test(norm));
}

/* B14 — mouse hover / picking performance caches and spatial index stay active. */
{
  const entities = read('entities.js');
  ok('snap and viewPrim caches present', /snapCache = new WeakMap/.test(app) && /viewPrimCache = new WeakMap/.test(app));
  ok('spatial grid indexes entity picking', /function ensureSpatialGrid\(/.test(app) && /function queryIndices\(/.test(app));
  ok('paper space bitmap cache active', /paperCache = \{ cv: null/.test(app) && /const samePView =/.test(app));
  ok('heavy hover uses bbox fast path', /function drawHoverFast\(/.test(app));
  ok('insert hitDist culls children via bbox', /const childMayHit = \(k, lim\)/.test(entities) && /if \(!childMayHit\(k, lim\)\) continue/.test(entities));
}

console.log(`app-robustness: ${checks} assertions passed`);
