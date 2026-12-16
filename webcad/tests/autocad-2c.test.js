// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Tests for 2C daily and productivity commands.
   Run with: node --test webcad/tests/autocad-2c.test.js */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const test = require('node:test');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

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
global.WebCAD = { S: {}, doc: { entities: [], layers: [{ name: '0', color: 7, visible: true }], blocks: {}, layouts: [], currentLayer: '0', textStyles: { Standard: { font: 'Arial', height: 0, width: 1 } }, dimStyles: { Standard: { scale: 1, txt: 2.5 } } }, refreshAll: noop };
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

function makeApi(initEnts = []) {
  let nextId = 200;
  const ents = initEnts.map((e) => ({ layer: '0', ...e }));
  const layers = [{ name: '0', color: 7, visible: true, frozen: false, locked: false, plot: true, transp: 0, desc: '', lt: 'CONTINUOUS', lw: 0.25 }];
  let curLayer = '0', selIds = [], clip = [], started = [], downloads = [];
  return {
    S: { precision: 2, dimStyle: 'Standard', textStyle: 'Standard' },
    ents, layers, logs: [], started, downloads,
    get selection() { return selIds; },
    visibleEntities: () => ents.filter((e) => !e._hidden),
    allEntities: () => ents,
    allLayers: () => layers,
    layer: (n) => layers.find((l) => l.name === n) || layers[0],
    currentLayer: () => curLayer,
    setCurrentLayer: (n) => { curLayer = n; },
    addLayer: (n, c = 7) => { const l = { name: n, color: c, visible: true, frozen: false, locked: false, plot: true, transp: 0, desc: '', lt: 'CONTINUOUS', lw: 0.25 }; layers.push(l); return l; },
    editable: () => true,
    get: (id) => { const e = ents.find((x) => x.id === id); return e ? JSON.parse(JSON.stringify(e)) : null; },
    add: (e) => { const n = { layer: curLayer, ...e, id: nextId++ }; ents.push(n); return n; },
    remove: (id) => { const i = ents.findIndex((x) => x.id === id); if (i >= 0) ents.splice(i, 1); },
    replace: (id, e) => { const i = ents.findIndex((x) => x.id === id); if (i >= 0) ents[i] = { ...e, id }; },
    reorder: (ids, where) => {
      const s = new Set(ids);
      const mv = ents.filter((e) => s.has(e.id)), rest = ents.filter((e) => !s.has(e.id));
      ents.length = 0;
      (where === 'front' ? [...rest, ...mv] : [...mv, ...rest]).forEach((e) => ents.push(e));
    },
    setSelection: (ids) => { selIds = ids.slice(); },
    setClipboard: (arr) => { clip = arr; },
    getClipboard: () => clip,
    blocks: () => ({}),
    defineBlock: noop,
    download: (fn, data, mime) => downloads.push({ fn, data, mime }),
    startCommand: (c) => started.push(c),
    markDirty: noop,
    log: function (m) { this.logs.push(m); },
  };
}

function runCmd(name, api, answers) {
  const gen = Commands.defs[name][0](api);
  let r = gen.next(), i = 0;
  while (!r.done) {
    assert.ok(i < answers.length, `${name}: unexpected prompt "${r.value.prompt}" at step ${i}`);
    r = gen.next(answers[i++]);
  }
  return api;
}

test('2C: HIDEOBJECTS, ISOLATEOBJECTS, UNISOLATEOBJECTS', () => {
  const api = makeApi([
    { id: 1, type: 'line', x1: 0, y1: 0, x2: 10, y2: 0 },
    { id: 2, type: 'circle', cx: 5, cy: 5, r: 2 },
    { id: 3, type: 'line', x1: 0, y1: 10, x2: 10, y2: 10 },
  ]);
  runCmd('HIDEOBJECTS', api, [[1]]);
  assert.equal(api.visibleEntities().length, 2);
  runCmd('UNISOLATEOBJECTS', api, []);
  assert.equal(api.visibleEntities().length, 3);
  runCmd('ISOLATEOBJECTS', api, [[2]]);
  assert.deepEqual(api.visibleEntities().map((e) => e.id), [2]);
  runCmd('UNISOLATEOBJECTS', api, []);
  assert.equal(api.visibleEntities().length, 3);
});

test('2C: ADDSELECTED and FILTER', () => {
  const api = makeApi([
    { id: 1, type: 'line', layer: 'WALLS', x1: 0, y1: 0, x2: 10, y2: 0 },
    { id: 2, type: 'circle', layer: '0', cx: 0, cy: 0, r: 5 },
  ]);
  api.addLayer('WALLS');
  runCmd('ADDSELECTED', api, [{ id: 1, pt: P(5, 0) }]);
  assert.equal(api.currentLayer(), 'WALLS');
  assert.deepEqual(api.started, ['LINE']);

  runCmd('FILTER', api, [K('Layer'), 'WALLS']);
  assert.deepEqual(api.selection, [1]);

  const orphanApi = makeApi([{ id: 5, type: 'line', layer: 'MISSING_LAYER', x1: 0, y1: 0, x2: 1, y2: 0 }]);
  orphanApi.layer = () => null;
  runCmd('FILTER', orphanApi, [K('Color'), '7']);
  assert.deepEqual(orphanApi.selection, [5]);
});

test('2C: TEXTTOFRONT, HATCHTOBACK, TEXTFIT, SPELL', () => {
  const api = makeApi([
    { id: 1, type: 'text', x: 0, y: 0, h: 2.5, text: 'teh lenght teh steal' },
    { id: 2, type: 'hatch', loops: [[P(0, 0), P(10, 0), P(10, 10)]], pattern: 'SOLID' },
    { id: 3, type: 'line', x1: 0, y1: 0, x2: 5, y2: 0 },
  ]);
  runCmd('HATCHTOBACK', api, []);
  assert.equal(api.ents[0].id, 2);
  runCmd('TEXTTOFRONT', api, [K('Text')]);
  assert.equal(api.ents[api.ents.length - 1].id, 1);
  runCmd('TEXTFIT', api, [{ id: 1, pt: P(0, 0) }, P(50, 0)]);
  assert.ok(api.ents.find((e) => e.id === 1).wf > 1);
  runCmd('SPELL', api, [K('Change'), K('Change')]);
  assert.equal(api.ents.find((e) => e.id === 1).text, 'the length the steal');
});

test('2C: DIMOVERRIDE, DIMJOGLINE (+ jog prims), DIMDISASSOCIATE', () => {
  const api = makeApi([
    { id: 1, type: 'dim', kind: 'linear', x1: 0, y1: 0, x2: 100, y2: 0, ox: 50, oy: 15, rot: 0, assoc: { a: { id: 9 } } },
  ]);
  runCmd('DIMOVERRIDE', api, [K('Prefix'), 'Ø', [1]]);
  assert.equal(api.ents[0].prefix, 'Ø');
  runCmd('DIMJOGLINE', api, [{ id: 1, pt: P(50, 15) }, P(30, 15)]);
  assert.ok(api.ents[0].jog > 0);
  const primsWithJog = Ent.prims(api.ents[0]);
  assert.ok(primsWithJog.filter((p) => p.k === 'seg').length >= 7, 'jog adds zigzag segments to dim line');
  runCmd('DIMDISASSOCIATE', api, [[1]]);
  assert.equal(api.ents[0].assoc, undefined);
});

test('2C: MLEADEREDIT, MLEADERALIGN, MLEADERCOLLECT', () => {
  const api = makeApi([
    { id: 1, type: 'leader', pts: [P(0, 0), P(10, 10)], text: 'NOTE A', h: 2.5 },
    { id: 2, type: 'leader', pts: [P(0, 20), P(20, 25)], text: 'NOTE B', h: 2.5 },
  ]);
  runCmd('MLEADEREDIT', api, [K('Add leader'), { id: 1, pt: P(5, 5) }, P(2, -5)]);
  assert.equal(api.ents[0].branches.length, 1);
  runCmd('MLEADERALIGN', api, [[1, 2], K('Vertical')]);
  assert.equal(api.ents[1].pts[1].x, 10);
  runCmd('MLEADERCOLLECT', api, [[1, 2]]);
  assert.equal(api.ents.length, 1);
  assert.match(api.ents[0].text, /NOTE A.*NOTE B/);
});

test('2C: BCOUNT, SKETCH, TABLEEXPORT, LAYWALK, MLSTYLE, ARRAYCLOSE & aliases', () => {
  const api = makeApi([
    { id: 1, type: 'insert', name: 'BOLT', x: 0, y: 0 },
    { id: 2, type: 'insert', name: 'BOLT', x: 10, y: 0 },
    { id: 3, type: 'table', title: 'BOM', x: 0, y: 0, data: [['Item', 'Qty'], ['Bolt', 2]] },
  ]);
  api.addLayer('DIMS');
  runCmd('BCOUNT', api, [[]]);
  assert.ok(api.logs.some((l) => /BOLT/.test(l) && /2/.test(l)));

  runCmd('SKETCH', api, [2, P(0, 0), P(5, 0), P(10, 2), null]);
  assert.ok(api.ents.some((e) => e.type === 'pline' && e.pts.length === 3));

  runCmd('TABLEEXPORT', api, [{ id: 3, pt: P(0, 0) }]);
  assert.equal(api.downloads.length, 1);
  assert.match(api.downloads[0].data, /Item,Qty/);

  runCmd('LAYWALK', api, ['DIMS', K('Keep')]);
  assert.equal(api.layers[0].visible, false);
  assert.equal(api.layers[1].visible, true);

  runCmd('MLSTYLE', api, [K('New'), 'WALL200', 200]);
  assert.equal(api.S.mlineStyle, 'WALL200');

  runCmd('ARRAYCLOSE', api, []);
  for (const a of ['UNHIDE', 'XBIND', 'LAYTRANS', 'CHECKSTANDARDS', 'STANDARDS', 'EATTEXT', 'DIMREASSOCIATE', 'ACTIVITYINSIGHTSOPEN', 'COUNTAREA', 'BDETECT']) {
    assert.ok(Commands.aliases[a], `alias ${a} registered`);
  }
});
