// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* AutoCAD 2027 direction: real commands must not be shadowed by UI stubs, core ribbon tabs keep their
   order, and the shared prompts / dialogs use AutoCAD wording.
   Run with: node webcad/tests/autocad-parity.test.js */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const test = require('node:test');

const root = path.join(__dirname, '..');
const jsDir = path.join(root, 'js');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const app = read('js/app.js');
const cmdSrc = read('js/commands.js');
const indexHtml = read('index.html');

/* -------------------------------- browser stubs -------------------------------- */
const noop = () => {};
function element() {
  return {
    style: {}, dataset: {}, children: [], childNodes: [],
    classList: { add: noop, remove: noop, toggle: noop, contains: () => false },
    setAttribute: noop, removeAttribute: noop, getAttribute: () => null,
    appendChild: noop, removeChild: noop, insertBefore: noop,
    addEventListener: noop, removeEventListener: noop,
    querySelector: () => null, querySelectorAll: () => [],
    getContext: () => new Proxy({ measureText: () => ({ width: 10 }) }, { get: (t, k) => (k in t ? t[k] : noop) }),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600 }),
    focus: noop, click: noop, remove: noop, cloneNode: () => element(),
    innerHTML: '', textContent: '', value: '', checked: false, width: 800, height: 600,
  };
}
global.window = global;
global.self = global;
global.document = {
  getElementById: () => null, querySelector: () => null, querySelectorAll: () => [],
  createElement: () => element(), createElementNS: () => element(), createTextNode: () => ({}),
  addEventListener: noop, removeEventListener: noop, body: element(), documentElement: element(), head: element(),
  fonts: { ready: Promise.resolve(), addEventListener: noop }, visibilityState: 'visible',
};
global.localStorage = { getItem: () => null, setItem: noop, removeItem: noop };
global.sessionStorage = global.localStorage;
global.location = { href: 'http://localhost/', search: '', hash: '' };
global.addEventListener = noop;
global.removeEventListener = noop;
global.matchMedia = () => ({ matches: false, addEventListener: noop, addListener: noop });
global.MutationObserver = class { observe() {} disconnect() {} };
global.ResizeObserver = class { observe() {} disconnect() {} };
global.requestAnimationFrame = () => 0;
global.cancelAnimationFrame = noop;
global.devicePixelRatio = 1;
global.Commands = { defs: {}, aliases: {}, selectObjects: function* () {} };
global.WebCAD = { S: {}, doc: { entities: [], layers: [] }, refreshAll: noop, log: noop };
global.createLogger = () => noop;

const html = read('index.html');
const scripts = [...html.matchAll(/<script src="js\/([^"]+)"><\/script>/g)].map((m) => m[1]);
const skip = new Set(['app.js', 'ui.js', 'desktop.js']);
let bundle = '';
for (const rel of scripts) {
  if (skip.has(rel)) continue;
  bundle += fs.readFileSync(path.join(jsDir, rel), 'utf8') + '\n;\n';
}
vm.runInThisContext(bundle + '\n;globalThis.__Commands = Commands;', { filename: 'cadora-commands.js' });
const Commands = global.__Commands;
const ui = vm.runInThisContext(fs.readFileSync(path.join(jsDir, 'ui.js'), 'utf8') + '\n;UI;', { filename: 'cadora-ui.js' });

test('IMMEDIATE table does not shadow real command generators', () => {
  const at = app.indexOf('const IMMEDIATE = {');
  const end = app.indexOf('\n  };', at);
  assert.ok(at >= 0 && end > at, 'IMMEDIATE table found');
  const src = app.slice(at, end);
  const shadowed = [];
  for (const m of src.matchAll(/[\n,{]\s*(?:'([^']+)'|"([^"]+)"|([A-Za-z_][A-Za-z0-9_]*))\s*:\s*\[/g)) {
    const name = m[1] || m[2] || m[3];
    if (name in Commands.defs) shadowed.push(name);
  }
  assert.deepStrictEqual(shadowed, [], 'real generators stay reachable from startCommand()');
});

test('core ribbon tabs keep the AutoCAD tab order before custom tabs', () => {
  const tabs = ui.RIBBON.map((t) => t.tab);
  const core = ['Home', 'Insert', 'Annotate', 'Parametric', 'View', 'Manage', 'Output', 'Collaborate'];
  const idx = core.map((name) => tabs.indexOf(name));
  assert.ok(idx.every((i) => i >= 0), `all core tabs present: ${tabs.join(', ')}`);
  assert.ok(idx.every((i, n) => n === 0 || i > idx[n - 1]), `core tabs ordered: ${tabs.join(', ')}`);
  const lastCore = Math.max(...idx);
  for (const name of ['Layout', 'Fasteners & Tools', 'Disciplines', 'AI & Automation']) {
    assert.ok(tabs.indexOf(name) > lastCore, `${name} stays after the core tabs`);
  }
});

test('LINE and PLINE prompts show their options in AutoCAD brackets', () => {
  const api = { add: () => ({ id: 1 }), remove: noop, preview: null };
  const line = Commands.defs.LINE[0](api);
  line.next();
  assert.equal(line.next({ x: 0, y: 0 }).value.prompt, 'Specify next point or [Undo]');
  const pline = Commands.defs.PLINE[0](api);
  pline.next();
  assert.equal(pline.next({ x: 0, y: 0 }).value.prompt, 'Specify next point or [Arc/Undo]');
});

test('VPORTS accepts the ribbon presets instead of prompting again', () => {
  const logs = [];
  const gen = Commands.defs.VPORTS[0]({ log: (m) => logs.push(m) }, '2H');
  assert.ok(gen.next().done, 'preset needs no further input');
  assert.match(logs.join(' '), /Two: Horizontal/);
});

test('settings and dimension-style dialogs use AutoCAD tab and button wording', () => {
  for (const label of ['Snap and Grid', 'Object Snap', 'Dynamic Input', '3D Viewport']) {
    assert.ok(indexHtml.includes(`>${label}</button>`), `Drafting Settings has a ${label} tab`);
  }
  assert.match(app, /\['Symbols and Arrows'/, 'Symbols and Arrows tab');
  assert.match(app, /\['Primary Units'/, 'Primary Units tab');
  assert.match(app, /\['Alternate Units'/, 'Alternate Units tab');
  assert.match(indexHtml, /id="dsPreviewCap"/, 'dimension style preview has a caption');
  assert.match(indexHtml, /<th>Freeze<\/th>/, 'Layer Properties Manager has a Freeze column');
  assert.match(app, /data-act="frz"/, 'layer rows expose Freeze/Thaw toggles');
  assert.match(app, /The current layer cannot be frozen/, 'current layer is protected from Freeze');
  assert.match(cmdSrc, /Specify second point of displacement/, 'MOVE/COPY use the AutoCAD displacement prompt');
});
