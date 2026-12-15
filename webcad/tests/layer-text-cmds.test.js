/* Node tests for Layer & Text utility commands (TXT2MTXT, TCOUNT, TORIENT, LAYTHW, LAYMRG, LAYDEL). */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

global.window = global;
global.Commands = { defs: {}, aliases: {}, selectObjects: function* (api, prompt) { return yield { type: 'select', prompt }; } };
for (const rel of ['geometry.js', 'mtext.js', 'entities.js', 'cadora-plus.js']) {
  const full = path.join(__dirname, '..', 'js', rel);
  vm.runInThisContext(fs.readFileSync(full, 'utf8'), { filename: full });
}

function makeEnv(initialEntities, initialLayers) {
  let nextId = 1;
  const doc = {
    entities: initialEntities.map((e) => ({ ...e, id: nextId++ })),
    layers: initialLayers || [{ name: '0', visible: true, locked: false, color: 7 }],
    layouts: [],
    blocks: {},
    currentLayer: '0',
  };
  let sel = [];
  const logs = [];
  global.WebCAD = { doc, refreshAll() {} };
  const api = {
    allEntities: () => doc.entities,
    allLayers: () => doc.layers,
    currentLayer: () => doc.currentLayer,
    setCurrentLayer: (n) => { doc.currentLayer = n; },
    layer: (n) => doc.layers.find((l) => l.name === n),
    layerExists: (n) => doc.layers.some((l) => l.name === n),
    removeLayers: (names) => { doc.layers = doc.layers.filter((l) => !names.includes(l.name)); },
    get: (id) => doc.entities.find((e) => e.id === id),
    add: (e) => { const t = { ...e, id: nextId++ }; doc.entities.push(t); return t; },
    replace: (id, e) => { const i = doc.entities.findIndex((x) => x.id === id); if (i >= 0) doc.entities[i] = { ...e, id }; },
    remove: (id) => { doc.entities = doc.entities.filter((x) => x.id !== id); },
    selection: () => sel,
    setSelection: (s) => { sel = [...s]; },
    markDirty: () => {},
    log: (m) => logs.push(m),
  };
  return { doc, api, logs };
}

function runCmd(name, api, answers) {
  const entry = Commands.defs[name];
  assert.ok(entry, `command ${name} must be registered`);
  const gen = entry[0](api);
  let step = gen.next();
  let idx = 0;
  while (!step.done) {
    assert.ok(idx < answers.length, `ran out of answers for ${name} at prompt: ${JSON.stringify(step.value)}`);
    step = gen.next(answers[idx++]);
  }
}

/* 1. TCOUNT: sort by X, Prefix from 10 step 5 */
{
  const { doc, api } = makeEnv([
    { type: 'text', x: 30, y: 0, h: 2.5, rot: 0, text: 'C', layer: '0' },
    { type: 'text', x: 10, y: 0, h: 2.5, rot: 0, text: 'A', layer: '0' },
    { type: 'text', x: 20, y: 0, h: 2.5, rot: 0, text: 'B', layer: '0' },
  ]);
  runCmd('TCOUNT', api, [
    doc.entities.map((e) => e.id),
    { option: 'X' },
    '10,5',
    { option: 'Prefix' },
  ]);
  assert.deepStrictEqual(doc.entities.map((e) => e.text), ['20C', '10A', '15B']);
}

/* 2. TORIENT: Most readable flips upside-down text (180 deg -> 0), then explicit 45 deg */
{
  const { doc, api } = makeEnv([
    { type: 'text', x: 0, y: 0, h: 2.5, rot: Math.PI, text: 'UPSIDE', layer: '0' },
  ]);
  runCmd('TORIENT', api, [doc.entities.map((e) => e.id), 'Most readable']);
  assert.ok(Math.abs(doc.entities[0].rot) < 1e-9, `expected 0 rad, got ${doc.entities[0].rot}`);

  runCmd('TORIENT', api, [doc.entities.map((e) => e.id), '45']);
  assert.ok(Math.abs(doc.entities[0].rot - Math.PI / 4) < 1e-9);
}

/* 3. TXT2MTXT: combines selected single-line texts top-to-bottom */
{
  const { doc, api } = makeEnv([
    { type: 'text', x: 0, y: 0, h: 2.5, rot: 0, text: 'Second', layer: '0' },
    { type: 'text', x: 0, y: 10, h: 2.5, rot: 0, text: 'First', layer: '0' },
  ]);
  runCmd('TXT2MTXT', api, [doc.entities.map((e) => e.id)]);
  assert.strictEqual(doc.entities.length, 1);
  assert.strictEqual(doc.entities[0].type, 'mtext');
  assert.strictEqual(doc.entities[0].text, 'First\nSecond');
}

/* 4. LAYTHW, LAYMRG, LAYDEL */
{
  const { doc, api } = makeEnv(
    [
      { type: 'line', x1: 0, y1: 0, x2: 10, y2: 0, layer: 'A' },
      { type: 'line', x1: 0, y1: 5, x2: 10, y2: 5, layer: 'B' },
      { type: 'line', x1: 0, y1: 9, x2: 10, y2: 9, layer: 'C' },
    ],
    [
      { name: '0', visible: true, locked: false, color: 7 },
      { name: 'A', visible: false, frozen: true, locked: false, color: 1 },
      { name: 'B', visible: true, locked: false, color: 2 },
      { name: 'C', visible: true, locked: false, color: 3 },
    ]
  );
  runCmd('LAYTHW', api, []);
  assert.strictEqual(api.layer('A').frozen, false);
  assert.strictEqual(api.layer('A').visible, true);

  runCmd('LAYMRG', api, [[doc.entities[0].id], { id: doc.entities[1].id }]);
  assert.strictEqual(api.layerExists('A'), false);
  assert.strictEqual(doc.entities[0].layer, 'B');

  runCmd('LAYDEL', api, [{ id: doc.entities[2].id }, { option: 'Yes' }]);
  assert.strictEqual(api.layerExists('C'), false);
  assert.strictEqual(doc.entities.length, 2);
}

console.log('layer-text-cmds: all assertions passed');
