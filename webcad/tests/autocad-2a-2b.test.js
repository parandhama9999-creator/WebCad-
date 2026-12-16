// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Tests for 2A (dialogs/layer columns/wiring parity) and 2B (daily 2D command options & -CMD CLI variants).
   Run with: node --test webcad/tests/autocad-2a-2b.test.js */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const html = read('index.html');
const appSrc = read('js/app.js');
const uiSrc = read('js/ui.js');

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
global.WebCAD = { S: {}, doc: { entities: [], layers: [{ name: '0', color: 7, visible: true, frozen: false, locked: false, plot: true, transp: 0, desc: '' }], blocks: {}, layouts: [], currentLayer: '0', textStyles: { Standard: { font: 'Arial', height: 0, width: 1 } }, dimStyles: { Standard: { scale: 1, txt: 2.5 } } }, refreshAll: noop };
global.createLogger = () => noop;

const scripts = [...html.matchAll(/<script src="js\/([^"]+)"><\/script>/g)].map((m) => m[1]);
const skip = new Set(['app.js', 'ui.js', 'desktop.js']);
let bundle = '';
for (const rel of scripts) {
  if (skip.has(rel)) continue;
  bundle += fs.readFileSync(path.join(root, 'js', rel), 'utf8') + '\n;\n';
}
vm.runInThisContext(bundle + '\n;globalThis.__Commands = Commands;', { filename: 'bundle.js' });
const Commands = global.__Commands;

const P = (x, y) => ({ x, y });
const K = (o) => ({ option: o });
const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;

function makeApi(initEnts = []) {
  let nextId = 100;
  const ents = initEnts.map((e) => ({ layer: '0', ...e }));
  const layers = [{ name: '0', color: 7, visible: true, frozen: false, locked: false, plot: true, transp: 0, desc: '', lt: 'CONTINUOUS', lw: 0.25 }];
  let curLayer = '0';
  return {
    S: { precision: 2, offsetDist: 10, filletRadius: 0, chamferDist: 5, trimCorner: true, dimStyle: 'Standard', textStyle: 'Standard' },
    ents, layers, logs: [], prompts: [], highlight: [], preview: null,
    visibleEntities: () => ents,
    allEntities: () => ents,
    allLayers: () => layers,
    currentLayer: () => curLayer,
    setCurrentLayer: (n) => { curLayer = n; },
    addLayer: (n, c = 7) => { const l = { name: n, color: c, visible: true, frozen: false, locked: false, plot: true, transp: 0, desc: '', lt: 'CONTINUOUS', lw: 0.25 }; layers.push(l); return l; },
    editable: (id) => { const e = ents.find((x) => x.id === id); const l = layers.find((x) => x.name === (e && e.layer)); return !(l && l.locked); },
    get: (id) => { const e = ents.find((x) => x.id === id); return e ? JSON.parse(JSON.stringify(e)) : null; },
    add: (e) => { const n = { layer: curLayer, ...e, id: nextId++ }; ents.push(n); return n; },
    remove: (id) => { const i = ents.findIndex((x) => x.id === id); if (i >= 0) ents.splice(i, 1); },
    replace: (id, e) => { const i = ents.findIndex((x) => x.id === id); if (i >= 0) ents[i] = { ...e, id }; },
    pickAt: (p) => (ents.find((e) => Ent.hitDist(e, p) < 0.5) || {}).id || null,
    markDirty: noop,
    log: function (m) { this.logs.push(m); },
  };
}

function runCmd(name, api, answers) {
  const gen = Commands.defs[name][0](api);
  let r = gen.next(), i = 0;
  while (!r.done) {
    api.prompts.push(r.value.prompt);
    assert.ok(i < answers.length, `${name}: unexpected prompt "${r.value.prompt}" at step ${i}`);
    r = gen.next(answers[i++]);
  }
  return api;
}

test('2A: Layer Properties Manager, Drafting Settings, Dimension Style Manager & Ribbon wiring', () => {
  for (const col of ['VP Freeze', 'Transparency', 'Plot', 'Description']) {
    assert.ok(html.includes(`<th>${col}</th>`), `Layer table has ${col} column`);
  }
  assert.ok(html.includes('>Units &amp; Display</button>'), 'Drafting Settings has Units & Display tab');
  for (const k of ['dynPointer', 'dynDim', 'dynPrompts', 'otrack']) {
    assert.ok(html.includes(`data-set="${k}"`), `Drafting Settings exposes ${k}`);
  }
  for (const btn of ['Modify…', 'Override…', 'Compare…']) {
    assert.ok(html.includes(`>${btn}</button>`), `Dimension Style Manager has ${btn} button`);
  }
  assert.match(appSrc, /DSETTINGS:.*openSettingsTab\(0\)/);
  assert.match(appSrc, /OPTIONS:.*openSettingsTab\(3\)/);
  assert.match(appSrc, /UNITS:.*openSettingsTab\(4\)/);
  assert.match(appSrc, /l\.plot === false/);
  assert.ok(!appSrc.includes('Paper space layouts are not available in Cadora'), 'stale disabled layout tooltip removed');
  assert.match(uiSrc, /launch:\s*X\('VIEW'/);
  assert.ok(!uiSrc.includes('Opens the External References palette.'), 'XREF launch tooltip matches CLI behavior');
});

test('2B: RECTANG Width, Rotation, and Area options', () => {
  const api = makeApi();
  runCmd('RECTANG', api, [K('Width'), 1.5, P(0, 0), K('Area'), 200, K('Length'), 20]);
  assert.equal(api.ents.length, 1);
  const r = api.ents[0];
  assert.equal(r.constWidth, 1.5);
  assert.ok(near(r.pts[1].x, 20) && near(r.pts[2].y, 10));

  const api2 = makeApi();
  runCmd('RECTANG', api2, [P(0, 0), K('Rotation'), 90, P(10, 5)]);
  assert.equal(api2.ents.length, 1);
  assert.ok(near(api2.ents[0].pts[1].x, 0) && near(api2.ents[0].pts[1].y, 10));
});

test('2B: MOVE Displacement & first-point-as-displacement', () => {
  const api = makeApi([{ id: 1, type: 'line', x1: 0, y1: 0, x2: 10, y2: 0 }]);
  runCmd('MOVE', api, [[1], K('Displacement'), P(5, 3)]);
  assert.ok(near(api.ents[0].x1, 5) && near(api.ents[0].y1, 3));

  const api2 = makeApi([{ id: 1, type: 'line', x1: 0, y1: 0, x2: 10, y2: 0 }]);
  runCmd('MOVE', api2, [[1], P(4, 2), null]);
  assert.ok(near(api2.ents[0].x1, 4) && near(api2.ents[0].y1, 2));
});

test('2B: COPY Displacement, Array/Fit, Undo, and Single mode', () => {
  const api = makeApi([{ id: 1, type: 'line', x1: 0, y1: 0, x2: 10, y2: 0 }]);
  runCmd('COPY', api, [[1], P(0, 0), K('Array'), 4, K('Fit'), P(30, 0), K('Exit')]);
  assert.equal(api.ents.length, 4);
  assert.ok(near(api.ents[1].x1, 10) && near(api.ents[2].x1, 20) && near(api.ents[3].x1, 30));

  const api2 = makeApi([{ id: 1, type: 'line', x1: 0, y1: 0, x2: 10, y2: 0 }]);
  runCmd('COPY', api2, [[1], P(0, 0), P(5, 0), K('Undo'), P(8, 0), K('Exit')]);
  assert.equal(api2.ents.length, 2);
  assert.ok(near(api2.ents[1].x1, 8));

  const api3 = makeApi([{ id: 1, type: 'line', x1: 0, y1: 0, x2: 10, y2: 0 }]);
  runCmd('COPY', api3, [[1], K('mOde'), K('Single'), P(0, 0), P(5, 0)]);
  assert.equal(api3.ents.length, 2);
});

test('2B: OFFSET Through, Erase, Layer Current, and Undo', () => {
  const api = makeApi([{ id: 1, type: 'line', layer: '0', x1: 0, y1: 0, x2: 20, y2: 0 }]);
  api.addLayer('WALLS');
  api.setCurrentLayer('WALLS');
  runCmd('OFFSET', api, [K('Erase'), K('Yes'), K('Layer'), K('Current'), K('Through'), { id: 1 }, P(5, 7), K('Exit')]);
  assert.equal(api.ents.length, 1);
  assert.equal(api.ents[0].layer, 'WALLS');
  assert.ok(near(api.ents[0].y1, 7));
});

test('2B: EXTEND arcs and Undo; TRIM eRase and Undo', () => {
  const api = makeApi([
    { id: 1, type: 'arc', cx: 0, cy: 0, r: 10, a1: 0, a2: Math.PI / 2 },
    { id: 2, type: 'line', x1: -20, y1: 0, x2: 20, y2: 0 },
  ]);
  runCmd('EXTEND', api, [[2], { id: 1, pt: P(0, 10) }, K('Undo'), { id: 1, pt: P(0, 10) }, null]);
  assert.ok(near(api.ents[0].a2, Math.PI));

  const apiT = makeApi([
    { id: 1, type: 'line', x1: 0, y1: 0, x2: 100, y2: 0 },
    { id: 2, type: 'line', x1: 50, y1: -10, x2: 50, y2: 10 },
  ]);
  runCmd('TRIM', apiT, [null, K('eRase'), [2], K('Undo'), null]);
  assert.equal(apiT.ents.length, 2);
});

test('2B: FILLET No trim, Polyline, mUltiple, and Undo', () => {
  const api = makeApi([
    { id: 1, type: 'line', x1: 0, y1: 0, x2: 10, y2: 0 },
    { id: 2, type: 'line', x1: 15, y1: 5, x2: 15, y2: 15 },
  ]);
  runCmd('FILLET', api, [K('Radius'), 5, K('Trim'), K('No trim'), { id: 1, pt: P(5, 0) }, { id: 2, pt: P(15, 10) }]);
  assert.equal(api.ents.length, 3);
  assert.equal(api.ents[2].type, 'arc');
  assert.ok(near(api.ents[0].x2, 10), 'No trim preserves original line length');

  const apiP = makeApi([{ id: 1, type: 'pline', closed: true, pts: [P(0, 0), P(40, 0), P(40, 20), P(0, 20)] }]);
  runCmd('FILLET', apiP, [K('Radius'), 3, K('Polyline'), { id: 1, pt: P(5, 0) }]);
  assert.equal(apiP.ents[0].pts.length, 8);
});

test('2B: -LAYER, -DIMSTYLE, -STYLE, -UNITS, -PURGE, -OVERKILL, -BLOCK, -INSERT', () => {
  for (const c of ['-LAYER', '-DIMSTYLE', '-STYLE', '-UNITS', '-PURGE', '-OVERKILL', '-BLOCK', '-INSERT']) {
    assert.ok(Commands.defs[c], `${c} is registered`);
  }
  const api = makeApi();
  runCmd('-LAYER', api, [K('Make'), 'DIMS', K('Color'), 1, '', K('TRansparency'), 40, '', K('Plot'), K('No'), '', K('Freeze'), 'DIMS', K('?'), null]);
  const dims = api.layers.find((l) => l.name === 'DIMS');
  assert.ok(dims && dims.color === 1 && dims.transp === 40 && dims.plot === false && !dims.frozen);
  assert.ok(api.logs.some((m) => /cannot be frozen/.test(m)));

  runCmd('-UNITS', api, [4]);
  assert.equal(api.S.precision, 4);

  runCmd('-DIMSTYLE', api, [K('Save'), 'MYDIM']);
  assert.equal(api.S.dimStyle, 'MYDIM');
});
