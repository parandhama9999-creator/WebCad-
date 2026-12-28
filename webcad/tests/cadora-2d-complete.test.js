// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Tests for cadora-2d.js complete 2D AutoCAD command parity.
   Run with: node --test webcad/tests/cadora-2d-complete.test.js */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const test = require('node:test');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const appSrc = fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8');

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
global.WebCAD = { S: {}, doc: { entities: [], layers: [{ name: '0', color: 7, visible: true }], blocks: {}, layouts: [], currentLayer: '0', constraints: [] }, refreshAll: noop };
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
  let nextId = 300;
  const ents = initEnts.map((e) => ({ layer: '0', ...e }));
  const layers = [{ name: '0', color: 7, visible: true, frozen: false, locked: false, plot: true, transp: 0, desc: '', lt: 'CONTINUOUS', lw: 0.25 }];
  const blocks = {};
  const vp = { id: 900, type: 'vport', x1: 10, y1: 10, x2: 110, y2: 110, cx: 0, cy: 0, k: 1, vpFrozen: [] };
  const vp2 = { id: 901, type: 'vport', x1: 120, y1: 10, x2: 200, y2: 110, cx: 0, cy: 0, k: 1, vpFrozen: [] };
  const layouts = [{ name: 'Layout1', ents: [vp, vp2] }];
  let curLayer = '0', selIds = [], clip = [], inLay = false, activeVp = vp, xrefTabs = [];
  global.WebCAD.doc = { entities: ents, layers, blocks, layouts, currentLayer: '0', constraints: [] };
  return {
    S: { precision: 2, aperture: 12, textHeight: 2.5 },
    ents, layers, blocks, layouts, logs: [], groupsMap: {}, xrefTabs,
    get selection() { return selIds; },
    get clipboard() { return clip; },
    setInLayout: (v) => { inLay = v; },
    setActiveVp: (v) => { activeVp = v; },
    visibleEntities: () => ents.filter((e) => !e._hidden),
    allEntities: () => ents,
    allLayers: () => layers,
    allLayouts: () => layouts,
    currentViewport: () => activeVp,
    inLayout: () => inLay,
    layer: (n) => layers.find((l) => l.name === n) || layers[0],
    currentLayer: () => curLayer,
    setCurrentLayer: (n) => { curLayer = n; },
    addLayer: (n, c = 7) => { const l = { name: n, color: c, visible: true, frozen: false, locked: false, plot: true, transp: 0, desc: '', lt: 'CONTINUOUS', lw: 0.25 }; layers.push(l); return l; },
    editable: () => true,
    get: (id) => { const e = ents.find((x) => x.id === id); return e ? JSON.parse(JSON.stringify(e)) : null; },
    add: (e) => { const n = { layer: curLayer, ...e, id: nextId++ }; ents.push(n); return n; },
    remove: (id) => { const i = ents.findIndex((x) => x.id === id); if (i >= 0) ents.splice(i, 1); },
    replace: (id, e) => { const i = ents.findIndex((x) => x.id === id); if (i >= 0) ents[i] = { ...e, id }; },
    setSelection: (ids) => { selIds = ids.slice(); },
    setClipboard: (arr) => { clip = arr; },
    getClipboard: () => clip,
    blocks: () => blocks,
    defineBlock: (n, def) => { blocks[n] = def; },
    groups: function () { return this.groupsMap; },
    setGroup: function (n, ids) { this.groupsMap[n] = ids; },
    openXrefTab: (n, list) => xrefTabs.push({ n, list }),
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

test('2D complete: SELECT, ISODRAFT, APERTURE, COPYTOLAYER, CUTBASE, CHSPACE', () => {
  const api = makeApi([
    { id: 1, type: 'line', x1: 0, y1: 0, x2: 10, y2: 0 },
    { id: 2, type: 'circle', cx: 5, cy: 5, r: 2 },
  ]);
  runCmd('SELECT', api, [[1, 2]]);
  assert.deepEqual(api.selection, [1, 2]);

  runCmd('ISODRAFT', api, [K('Left')]);
  assert.equal(api.S.isoplane, 'left');
  assert.equal(api.S.ortho, true);
  runCmd('ISODRAFT', api, [K('Orthographic')]);
  assert.equal(api.S.isoplane, null);

  runCmd('APERTURE', api, [18]);
  assert.equal(api.S.aperture, 18);

  runCmd('COPYTOLAYER', api, [[1], 'COPY_L', P(0, 0), P(5, 5)]);
  assert.equal(api.ents.length, 3);
  assert.equal(api.ents[2].layer, 'COPY_L');

  runCmd('CHSPACE', api, [[1]]);
  assert.equal(api.layouts[0].ents.length, 3);

  runCmd('CUTBASE', api, [[2], P(5, 5)]);
  assert.equal(api.clipboard.length, 1);
  assert.ok(!api.ents.some((e) => e.id === 2));
});

test('2D complete: TEXTALIGN, ARCTEXT, UPDATEFIELD, HATCH*, TABLE*, DIMREGEN, CENTER*', () => {
  const api = makeApi([
    { id: 1, type: 'text', x: 5, y: 10, h: 2.5, text: 'A' },
    { id: 2, type: 'text', x: 25, y: 30, h: 2.5, text: 'B' },
    { id: 3, type: 'arc', cx: 0, cy: 0, r: 20, a1: 0, a2: Math.PI },
    { id: 4, type: 'hatch', loops: [[P(0, 0), P(10, 0), P(10, 10)]], pattern: 'SOLID' },
    { id: 5, type: 'pline', closed: true, pts: [P(0, 0), P(20, 0), P(20, 20), P(0, 20)] },
    { id: 6, type: 'table', x: 0, y: 0, data: [['H1', 'H2'], ['A', 'B']] },
    { id: 7, type: 'line', x1: 0, y1: 0, x2: 10, y2: 0 },
    { id: 8, type: 'dim', kind: 'linear', x1: 0, y1: 0, x2: 10, y2: 0, ox: 5, oy: 5 },
  ]);
  api.defineBlock('NUT', { base: P(0, 0), ents: [] });

  runCmd('TEXTALIGN', api, [[1, 2], K('Vertical')]);
  assert.equal(api.ents.find((e) => e.id === 2).x, 5);

  runCmd('ARCTEXT', api, [{ id: 3, pt: P(0, 20) }, 'CAD', 3]);
  assert.equal(api.ents.filter((e) => e.type === 'text').length, 5);

  runCmd('HATCHGENERATEBOUNDARY', api, [[4]]);
  assert.equal(api.ents.filter((e) => e.type === 'pline').length, 2);

  runCmd('HATCHSETBOUNDARY', api, [{ id: 4, pt: P(5, 2) }, { id: 5, pt: P(10, 0) }]);
  assert.equal(api.ents.find((e) => e.id === 4).loops[0].length, 4);

  runCmd('HATCHSETORIGIN', api, [{ id: 4, pt: P(5, 2) }, P(2, 3)]);
  assert.deepEqual(api.ents.find((e) => e.id === 4).origin, P(2, 3));

  runCmd('TABLEDIT', api, [{ id: 6, pt: P(0, 0) }, 2, 2, 'UPDATED']);
  assert.equal(api.ents.find((e) => e.id === 6).data[1][1], 'UPDATED');

  runCmd('MATCHCELL', api, [{ id: 6, pt: P(0, 0) }, 2, 2, 1, 1]);
  assert.equal(api.ents.find((e) => e.id === 6).data[0][0], 'UPDATED');

  runCmd('TINSERT', api, [{ id: 6, pt: P(0, 0) }, 'NUT', 1, 2]);
  assert.equal(api.ents.find((e) => e.id === 6).data[0][1], '[Block: NUT]');

  runCmd('DIMREGEN', api, []);
  runCmd('CENTERREASSOCIATE', api, [{ id: 7, pt: P(5, 0) }, { id: 3, pt: P(0, 20) }]);
  assert.equal(api.ents.find((e) => e.id === 7).centerAssoc, 3);
  runCmd('CENTERDISASSOCIATE', api, [[7]]);
  assert.equal(api.ents.find((e) => e.id === 7).centerAssoc, undefined);
});

test('2D complete: VPLAYER, LAYVPI, MINSERT, ATT*, RESETBLOCK, XOPEN, DCCONVERT, DBLIST, HYPERLINK', () => {
  const api = makeApi([
    { id: 1, type: 'line', layer: 'WALLS', x1: 0, y1: 0, x2: 10, y2: 0 },
    { id: 2, type: 'dim', kind: 'linear', x1: 0, y1: 0, x2: 20, y2: 0, ox: 10, oy: 5 },
    { id: 3, type: 'insert', name: 'TAG', x: 0, y: 0, sx: 2, sy: 2, rot: 1, attribs: { ID: '101' } },
  ]);
  api.addLayer('WALLS');
  api.defineBlock('TAG', { base: P(0, 0), ents: [{ type: 'attdef', tag: 'ID', prompt: 'ID?', def: '1' }] });
  api.defineBlock('X_PART', { base: P(0, 0), xref: 'part.dxf', ents: [{ type: 'line', x1: 0, y1: 0, x2: 5, y2: 0 }] });

  runCmd('VPLAYER', api, [K('Freeze'), 'WALLS']);
  assert.ok(api.layouts[0].ents[0].vpFrozen.includes('WALLS'));
  runCmd('LAYVPI', api, [{ id: 1, pt: P(5, 0) }]);
  assert.ok(api.layouts[0].ents[1].vpFrozen.includes('WALLS'));

  runCmd('MINSERT', api, ['TAG', P(0, 0), 2, 3, 10, 10]);
  assert.equal(api.ents.filter((e) => e.type === 'insert' && e.name === 'TAG').length, 7);

  runCmd('ATTDISP', api, [K('ON')]);
  assert.equal(api.S.attDisp, 'ON');

  runCmd('ATTIPEDIT', api, [{ id: 3, pt: P(0, 0) }, '202']);
  assert.equal(api.ents.find((e) => e.id === 3).attribs.ID, '202');

  runCmd('RESETBLOCK', api, [[3]]);
  assert.equal(api.ents.find((e) => e.id === 3).sx, 1);

  runCmd('XOPEN', api, [null]);
  assert.equal(api.xrefTabs.length, 1);

  runCmd('DCCONVERT', api, [[2]]);
  assert.equal(global.WebCAD.doc.constraints.length, 0);      // the dimension measures no object: it stays a dimension (before 1.2.163 a constraint without points was made)
  assert.ok(api.ents.some((e) => e.id === 2 && e.type === 'dim'));

  runCmd('DBLIST', api, []);
  assert.ok(api.logs.some((l) => /DBLIST:/.test(l)));

  runCmd('HYPERLINK', api, [[1], 'https://example.com']);
  assert.equal(api.ents.find((e) => e.id === 1).url, 'https://example.com');
  runCmd('GOTOURL', api, [{ id: 1, pt: P(5, 0) }]);
  assert.ok(api.logs.some((l) => /https:\/\/example\.com/.test(l)));
  runCmd('DETACHURL', api, [[1]]);
  assert.equal(api.ents.find((e) => e.id === 1).url, undefined);
});

test('2D complete: all remaining -CMD variants, aliases, and IMMEDIATE UI commands', () => {
  const hyphenated = [
    '-ARRAY','-BOUNDARY','-HATCH','-HATCHEDIT','-MTEXT','-TABLE','-GROUP',
    '-LAYDEL','-LAYMCH','-LAYMRG','-REFEDIT','-WBLOCK','-XBIND','-XREF',
    '-BEDIT','-PLOTSTYLE','-SCALELISTEDIT','-DIMINSPECT','-MLEDIT','-COLOR',
    '-LINETYPE','-LWEIGHT','-COPYTOLAYER',
  ];
  for (const c of hyphenated) assert.ok(Commands.defs[c], `${c} registered`);
  for (const a of ['ATTACHURL', 'MTEDIT', 'BHATCH', 'CLASSICXREF', 'EXTERNALREFERENCES', 'SE', 'OS', 'TO', 'HIDE', 'HI', 'SHADE']) {
    assert.ok(Commands.aliases[a], `alias ${a} registered`);
  }
  for (const im of ['LAYERPALETTE', 'CLASSICLAYER', 'LAYERCLOSE', 'CLASSICINSERT', 'COMMANDLINEHIDE', 'TEXTSCR', 'GRAPHSCR', 'HIDEPALETTES', 'MODEL', 'RIBBON', 'RIBBONCLOSE', 'JPGOUT', 'COPYHIST']) {
    assert.ok(appSrc.includes(`${im}:`), `IMMEDIATE ${im} registered in app.js`);
  }
});

test('2D fixes: VPLAYER case-insensitive freeze, CHSPACE active layout, and ATTDISP rendering', () => {
  const api = makeApi([
    { id: 1, type: 'line', x1: 0, y1: 0, x2: 5, y2: 0 },
  ]);
  api.addLayer('Walls');
  const vp2 = { id: 99, type: 'vport', x1: 0, y1: 0, x2: 100, y2: 100, cx: 0, cy: 0, k: 1, vpFrozen: [] };
  api.layouts.push({ name: 'Layout2', ents: [vp2] });
  api.setActiveVp(vp2);
  runCmd('VPLAYER', api, [K('Freeze'), 'walls']);
  assert.ok(vp2.vpFrozen.includes('Walls'), 'VPLAYER canonicalizes layer name casing');

  runCmd('CHSPACE', api, [[1]]);
  assert.equal(api.layouts[1].ents.length, 2, 'CHSPACE places objects on Layout2 owning the active viewport');
  assert.equal(api.layouts[0].ents.length, 2, 'CHSPACE leaves Layout1 untouched');

  Ent.setBlockSource(() => global.WebCAD.doc.blocks);
  global.WebCAD.doc.blocks.ATTB = {
    base: { x: 0, y: 0 },
    ents: [
      { type: 'attdef', tag: 'VIS', x: 0, y: 0, h: 2.5, def: 'V' },
      { type: 'attdef', tag: 'HID', x: 0, y: 5, h: 2.5, def: 'H', invisible: true },
    ],
  };
  const ins = { id: 10, type: 'insert', name: 'ATTB', x: 0, y: 0, sx: 1, sy: 1, rot: 0, attribs: { VIS: 'ShowMe', HID: 'Secret' } };
  global.WebCAD.S.attDisp = 'Normal';
  assert.deepEqual(Ent.prims(ins).filter((p) => p.k === 'text').map((p) => p.s), ['ShowMe']);
  global.WebCAD.S.attDisp = 'ON';
  assert.deepEqual(Ent.prims(ins).filter((p) => p.k === 'text').map((p) => p.s), ['ShowMe', 'Secret']);
  global.WebCAD.S.attDisp = 'OFF';
  assert.deepEqual(Ent.prims(ins).filter((p) => p.k === 'text').map((p) => p.s), []);
  global.WebCAD.S.attDisp = 'Normal';

  const radDim = { id: 11, type: 'dim', kind: 'rad', x1: 0, y1: 0, r: 50, ox: 150, oy: 0, dimstyle: 'Standard' };
  const rg = Ent.grips(radDim);
  assert.ok(rg[1].x < 70 && rg[1].x > 50, 'text grip sits at the clamped visible landing point');
  const movedFree = JSON.parse(JSON.stringify(radDim));
  rg[1].move(movedFree, { x: 160, y: 20 });
  assert.equal(movedFree._free, true);
  assert.ok(Ent.prims(movedFree).some((p) => p.k === 'seg' && p.b.x > 140), 'free-dragged rad text moves leader outward');

  const cenDim = { id: 12, type: 'dim', kind: 'rad', x1: 10, y1: 10, r: 20, ox: 10, oy: 10, dimstyle: 'Standard' };
  const cg = Ent.grips(cenDim);
  const turned = JSON.parse(JSON.stringify(cenDim));
  cg[0].move(turned, { x: 10, y: 40 });
  assert.ok(turned.oy > 15, 'arrow grip still rotates even when o initially coincided with centre');
});
