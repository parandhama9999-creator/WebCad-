// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
/* Registry consistency: loads the real command modules under Node, checks every alias target,
 * and verifies the generated assistant help index covers the registry (B3, B6).
 * Run with: node webcad/tests/registry-consistency.test.js */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const jsDir = path.join(root, 'js');
const app = fs.readFileSync(path.join(jsDir, 'app.js'), 'utf8');

/* ------------------------------- browser stubs ------------------------------- */
const noop = () => {};
function context2d() {
  const base = {
    measureText: () => ({ width: 10 }),
    createLinearGradient: () => ({ addColorStop: noop }),
    createRadialGradient: () => ({ addColorStop: noop }),
    createPattern: () => ({}),
    getImageData: () => ({ data: new Uint8ClampedArray(4) }),
    createImageData: () => ({ data: new Uint8ClampedArray(4) }),
  };
  return new Proxy(base, {
    get(target, key) { return key in target ? target[key] : noop; },
    set(target, key, value) { target[key] = value; return true; },
  });
}
function element() {
  return {
    style: {}, dataset: {}, children: [], childNodes: [], parentNode: null,
    classList: { add: noop, remove: noop, toggle: noop, contains: () => false },
    setAttribute: noop, removeAttribute: noop, getAttribute: () => null,
    appendChild: noop, removeChild: noop, insertBefore: noop,
    addEventListener: noop, removeEventListener: noop,
    querySelector: () => null, querySelectorAll: () => [],
    getContext: () => context2d(),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600 }),
    focus: noop, click: noop, remove: noop,
    cloneNode() { return element(); },
    innerHTML: '', textContent: '', value: '', checked: false, width: 800, height: 600,
  };
}
global.window = global;
global.self = global;
function defineGlobal(name, value) {
  try { global[name] = value; } catch (e) { /* getter-only in newer Node */ }
  if (global[name] !== value) Object.defineProperty(global, name, { value, configurable: true, writable: true });
}
defineGlobal('navigator', { userAgent: 'node', clipboard: { writeText: async () => {} } });
global.document = {
  getElementById: () => null, querySelector: () => null, querySelectorAll: () => [],
  createElement: () => element(), createElementNS: () => element(), createTextNode: () => ({}),
  addEventListener: noop, removeEventListener: noop,
  body: element(), documentElement: element(), head: element(),
  fonts: { ready: Promise.resolve(), addEventListener: noop },
  visibilityState: 'visible',
};
const memoryStore = { getItem: () => null, setItem: noop, removeItem: noop };
global.localStorage = memoryStore;
global.sessionStorage = memoryStore;
defineGlobal('location', { href: 'http://localhost/', search: '', hash: '' });
global.addEventListener = noop;
global.removeEventListener = noop;
global.matchMedia = () => ({ matches: false, addEventListener: noop, addListener: noop });
global.MutationObserver = class { observe() {} disconnect() {} };
global.ResizeObserver = class { observe() {} disconnect() {} };
global.requestAnimationFrame = () => 0;
global.cancelAnimationFrame = noop;
global.devicePixelRatio = 1;
global.Commands = { defs: {}, aliases: {}, selectObjects: function* () {} };
global.WebCAD = { S: {}, doc: { entities: [], layers: [{ name: '0' }], blocks: {}, layouts: [], currentLayer: '0' }, refreshAll: noop };
global.createLogger = () => noop;

/* Load every page script except the ones that require a live DOM application shell. */
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const scripts = [...html.matchAll(/<script src="js\/([^"]+)"><\/script>/g)].map((m) => m[1]);
const skip = new Set(['app.js', 'ui.js', 'desktop.js']);
const loadErrors = [];
let bundle = '';
for (const rel of scripts) {
  if (skip.has(rel)) continue;
  bundle += fs.readFileSync(path.join(jsDir, rel), 'utf8') + '\n;\n';
}
try {
  vm.runInThisContext(bundle + '\n;globalThis.__Commands = Commands;', { filename: 'webcad-registry-bundle.js' });
} catch (err) {
  loadErrors.push(err);
}
assert.deepStrictEqual(loadErrors.map((e) => e.message), [], 'command modules load without errors');

const Commands = global.__Commands;
assert.ok(Commands && Commands.defs && Commands.aliases, 'registry is available');
const defs = Object.keys(Commands.defs);
const aliases = Object.keys(Commands.aliases);

/* Names registered in app.js's IMMEDIATE table, the other place a command may live. */
const immAt = app.indexOf('const IMMEDIATE = {');
const immEnd = app.indexOf('\n  };', immAt);
assert.ok(immAt >= 0 && immEnd > immAt, 'IMMEDIATE table found');
const immediate = new Set();
const immSrc = app.slice(immAt, immEnd);
for (const m of immSrc.matchAll(/[\n,{]\s*(?:'([^']+)'|"([^"]+)"|([A-Za-z_][A-Za-z0-9_]*))\s*:\s*\[/g)) {
  immediate.add(m[1] || m[2] || m[3]);
}

let checks = 0;
function ok(name, cond) { checks++; assert.ok(cond, name); }

ok(`registry loaded (${defs.length} defs, ${aliases.length} aliases)`, defs.length >= 300 && aliases.length >= 180);
ok('runtime IMMEDIATE includes DIMSTYLE', immediate.has('DIMSTYLE'));

/* B6: every alias target resolves to a definition or an immediate command. */
const dangling = aliases.filter((a) => !Commands.defs[Commands.aliases[a]] && !immediate.has(Commands.aliases[a]));
ok(`all alias targets resolve (dangling: ${dangling.join(', ')})`, dangling.length === 0);
ok('DDIM remains the standard alias', Commands.aliases.DDIM === 'DIMSTYLE');

/* B3: the generated help index is exactly what the generator builds and covers the registry. */
const Gen = require(path.join(jsDir, 'assistant', 'gen-help-index.js'));
const built = Gen.build();
const committed = JSON.parse(fs.readFileSync(path.join(jsDir, 'assistant', 'help-index.json'), 'utf8'));
ok('help index is up to date with the generator', JSON.stringify(built) === JSON.stringify(committed));

const names = new Set(committed.map((e) => e.name));
for (const name of ['ARRAY', 'ARRAYRECT', 'ARRAYPOLAR', 'ARRAYPATH', 'ARRAYEDIT', 'DIMDATUM', '-PARAMETERS', '3DARRAY']) {
  ok(`help index includes ${name}`, names.has(name));
}
ok('help index keeps the AR alias for ARRAY', (committed.find((e) => e.name === 'ARRAY') || {}).aliases.includes('AR'));
ok('help index keeps the 3A alias for 3DARRAY', (committed.find((e) => e.name === '3DARRAY') || {}).aliases.includes('3A'));
ok('help index keeps the VS alias on VIEWSECTION (browser order)', (committed.find((e) => e.name === 'VIEWSECTION') || {}).aliases.includes('VS'));

const seenNames = new Set(), seenAliases = new Map();
let badEntry = 0;
for (const e of committed) {
  if (!e || typeof e.name !== 'string' || !e.name || typeof e.description !== 'string' || !e.description) badEntry++;
  if (seenNames.has(e.name)) badEntry++;
  seenNames.add(e.name);
  for (const a of e.aliases || []) {
    if (seenAliases.has(a) && seenAliases.get(a) !== e.name) badEntry++;
    seenAliases.set(a, e.name);
  }
}
ok('help index entries and alias ownership are unique', badEntry === 0);

console.log(`registry-consistency: ${checks} assertions passed (${defs.length} defs, ${aliases.length} aliases, ${committed.length} indexed)`);
