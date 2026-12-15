/* Node tests for AutoCAD 2024 commands: MLEADER, XCLIP, IMAGECLIP, BURST, NCOPY, DIMBREAK, SCALELISTEDIT. */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

global.window = global;
global.Commands = {
  defs: {},
  aliases: {},
  selectObjects: function* (api, prompt) { return yield { type: 'select', prompt }; },
};

for (const rel of ['geometry.js', 'mtext.js', 'entities.js', 'cadora-plus.js', 'cadora-plus3.js']) {
  const full = path.join(__dirname, '..', 'js', rel);
  vm.runInThisContext(fs.readFileSync(full, 'utf8'), { filename: full });
}

function makeEnv(initialEntities = [], blocks = {}) {
  let nextId = 1;
  const doc = {
    entities: initialEntities.map((e) => ({ ...e, id: nextId++ })),
    layers: [{ name: '0', visible: true, locked: false, color: 7 }],
    layouts: [],
    blocks,
    currentLayer: '0',
    annoScale: 1,
  };
  let sel = [];
  const logs = [];
  global.WebCAD = { doc, refreshAll() {}, S: { dimStyle: 'Standard', textHeight: 2.5 } };
  Ent.setBlockSource(() => doc.blocks);
  Ent.setStyleSource(() => ({ dimStyles: {}, textStyles: {} }));
  const api = {
    S: global.WebCAD.S,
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

/* 1. MLEADER + MLD alias */
{
  assert.strictEqual(Commands.aliases.MLD, 'MLEADER');
  const { doc, api } = makeEnv();
  runCmd('MLEADER', api, [{ x: 0, y: 0 }, { x: 10, y: 10 }, null, 'NOTE 1']);
  assert.strictEqual(doc.entities.length, 1);
  assert.strictEqual(doc.entities[0].type, 'leader');
  assert.strictEqual(doc.entities[0].text, 'NOTE 1');
  assert.ok(doc.entities[0].landingDist > 0);
}

/* 2. XCLIP (New boundary, OFF, ON, Delete) */
{
  assert.strictEqual(Commands.aliases.XC, 'XCLIP');
  const blocks = {
    BIG: {
      base: { x: 0, y: 0 },
      ents: [{ type: 'line', x1: 0, y1: 0, x2: 100, y2: 100, layer: '0' }],
    },
  };
  const { doc, api } = makeEnv([{ type: 'insert', name: 'BIG', x: 0, y: 0, sx: 1, sy: 1, rot: 0, layer: '0' }], blocks);
  const id = doc.entities[0].id;
  runCmd('XCLIP', api, [[id], { option: 'New boundary' }, { x: 10, y: 10 }, { x: 40, y: 40 }]);
  assert.ok(doc.entities[0].clip && !doc.entities[0].clip.off);
  const b = Ent.bbox(doc.entities[0]);
  assert.strictEqual(b.x1, 10);
  assert.strictEqual(b.x2, 40);
  assert.ok(Ent.hitDist(doc.entities[0], { x: 90, y: 90 }, 1) > 10, 'point outside XCLIP boundary must not hit hidden child');

  runCmd('XCLIP', api, [[id], { option: 'OFF' }]);
  assert.strictEqual(doc.entities[0].clip.off, true);
  assert.strictEqual(Ent.bbox(doc.entities[0]).x2, 100);

  runCmd('XCLIP', api, [[id], { option: 'ON' }]);
  assert.strictEqual(doc.entities[0].clip.off, false);

  runCmd('XCLIP', api, [[id], { option: 'Delete' }]);
  assert.strictEqual(doc.entities[0].clip, undefined);
}

/* 3. IMAGECLIP */
{
  assert.strictEqual(Commands.aliases.ICL, 'IMAGECLIP');
  const { doc, api } = makeEnv([{ type: 'image', x: 0, y: 0, w: 100, h: 80, rot: 0, src: 'data:,', layer: '0' }]);
  const id = doc.entities[0].id;
  runCmd('IMAGECLIP', api, [[id], { option: 'New boundary' }, { x: 20, y: 20 }, { x: 60, y: 50 }]);
  assert.ok(doc.entities[0].clip && !doc.entities[0].clip.off);
  assert.strictEqual(Ent.bbox(doc.entities[0]).x1, 20);
  assert.strictEqual(Ent.bbox(doc.entities[0]).x2, 60);
  const moved = Ent.transform(doc.entities[0], G.mTranslate(10, 5));
  assert.strictEqual(moved.clip.pts[0].x, 30);
}

/* 4. BURST preserves attribute values as text */
{
  const blocks = {
    TAGBLK: {
      base: { x: 0, y: 0 },
      ents: [
        { type: 'circle', cx: 0, cy: 0, r: 5, layer: '0' },
        { type: 'attdef', tag: 'NO', def: '00', x: 0, y: 0, h: 2.5, rot: 0, layer: '0' },
      ],
    },
  };
  const { doc, api } = makeEnv([{ type: 'insert', name: 'TAGBLK', x: 10, y: 20, sx: 1, sy: 1, rot: 0, attribs: { NO: 'A-12' }, layer: '0' }], blocks);
  runCmd('BURST', api, [[doc.entities[0].id]]);
  assert.strictEqual(doc.entities.length, 2);
  const txt = doc.entities.find((e) => e.type === 'text');
  assert.ok(txt, 'BURST must emit text entity for attribute');
  assert.strictEqual(txt.text, 'A-12');
}

/* 5. NCOPY copies nested entity out of block */
{
  const blocks = {
    NEST: {
      base: { x: 0, y: 0 },
      ents: [
        { type: 'line', x1: 0, y1: 0, x2: 20, y2: 0, layer: '0' },
        { type: 'circle', cx: 50, cy: 50, r: 5, layer: '0' },
      ],
    },
  };
  const { doc, api } = makeEnv([{ type: 'insert', name: 'NEST', x: 10, y: 0, sx: 1, sy: 1, rot: 0, layer: '0' }], blocks);
  runCmd('NCOPY', api, [{ id: doc.entities[0].id, pt: { x: 20, y: 0 } }, { x: 0, y: 0 }, { x: 0, y: 30 }, null]);
  assert.strictEqual(doc.entities.length, 2);
  assert.strictEqual(doc.entities[1].type, 'line');
  assert.strictEqual(doc.entities[1].x1, 10);
  assert.strictEqual(doc.entities[1].y1, 30);
  assert.strictEqual(doc.entities[1].x2, 30);
}

/* 6. DIMBREAK (Auto & Remove) */
{
  const { doc, api } = makeEnv([
    { type: 'dim', x1: 0, y1: 0, x2: 100, y2: 0, ox: 50, oy: 20, rot: 0, layer: '0' },
    { type: 'line', x1: 25, y1: -5, x2: 25, y2: 30, layer: '0' },
  ]);
  const dimId = doc.entities[0].id;
  const beforeSegs = Ent.prims(doc.entities[0]).filter((pr) => pr.k === 'seg').length;
  runCmd('DIMBREAK', api, [{ id: dimId }, { option: 'Auto' }]);
  assert.ok(Array.isArray(doc.entities[0].breaks) && doc.entities[0].breaks.length === 1);
  const afterSegs = Ent.prims(doc.entities[0]).filter((pr) => pr.k === 'seg').length;
  assert.strictEqual(afterSegs, beforeSegs + 1, 'breaking dim line must split 1 segment into 2');

  runCmd('DIMBREAK', api, [{ id: dimId }, { option: 'Remove' }]);
  assert.strictEqual(doc.entities[0].breaks, undefined);
}

/* 7. SCALELISTEDIT (Add, Delete, Set, Reset) */
{
  const { doc, api } = makeEnv();
  runCmd('SCALELISTEDIT', api, [{ option: 'Add' }, '1:25', { option: 'Set' }, '1:25']);
  assert.ok(doc.scaleList.some((x) => Math.abs(x - 25) < 1e-6));
  assert.strictEqual(doc.annoScale, 25);

  runCmd('SCALELISTEDIT', api, [{ option: 'Delete' }, '1:200', { option: 'Reset' }]);
  assert.ok(doc.scaleList.some((x) => Math.abs(x - 200) < 1e-6), 'Reset must restore default scales');
}

/* 8. Ribbon panel drop-down drawers and Snap override menu icons in ui.js */
{
  const uiFull = path.join(__dirname, '..', 'js', 'ui.js');
  vm.runInThisContext(fs.readFileSync(uiFull, 'utf8'), { filename: uiFull });
  const tabsEl = { innerHTML: '' }, bodyEl = { innerHTML: '' };
  UI.build(tabsEl, bodyEl);
  assert.ok(bodyEl.innerHTML.includes('class="rp-title rp-more"'), 'panels with drawers must render dropdown button');
  assert.ok(bodyEl.innerHTML.includes('Draw <span class="rp-chev">'), 'Draw panel must have drop-down drawer');
  for (const k of ['snap_tt', 'snap_from', 'snap_end', 'snap_mid', 'snap_int', 'snap_appint', 'snap_ext', 'snap_cen', 'snap_gcen', 'snap_quad', 'snap_tan', 'snap_per', 'snap_par', 'snap_nod', 'snap_ins', 'snap_nea', 'snap_none', 'snap_set']) {
    assert.ok(UI.ICONS[k], `missing snap icon ${k}`);
  }
}

/* TRIM: works on standalone single line in Quick Mode (<select all>) as well as intersecting joints */
{
  const cmdFull = path.join(__dirname, '..', 'js', 'commands.js');
  vm.runInThisContext(fs.readFileSync(cmdFull, 'utf8'), { filename: cmdFull });
  const runTrim = (entsInit, steps) => {
    let nextId = 100;
    const ents = entsInit.map((e) => ({ ...e }));
    const logs = [];
    const api = {
      visibleEntities: () => ents,
      get: (id) => ents.find((e) => e.id === id) || null,
      editable: () => true,
      pickAt: (p) => (ents.find((e) => Ent.hitDist(e, p) < 5) || {}).id || null,
      remove: (id) => { const i = ents.findIndex((e) => e.id === id); if (i >= 0) ents.splice(i, 1); },
      add: (e) => { const n = { ...e, id: nextId++ }; ents.push(n); return n; },
      log: (m) => logs.push(m),
      highlight: [],
    };
    const g = Commands.defs.TRIM[0](api);
    let r = g.next();
    for (const st of steps) {
      if (r.done) break;
      if (typeof st === 'function') st(api);
      else r = g.next(st);
    }
    return { ents, logs };
  };

  // 1. Standalone single line with <select all> (null): preview + remove
  let prevOut = null;
  const r1 = runTrim(
    [{ id: 1, type: 'line', x1: 0, y1: 0, x2: 100, y2: 0, layer: '0' }],
    [null, (api) => { prevOut = api.preview({ x: 50, y: 0 }); }, { id: 1, pt: { x: 50, y: 0 } }, null],
  );
  assert.strictEqual(prevOut.length, 1, 'standalone single line must show cut preview in Quick Mode');
  assert.strictEqual(prevOut[0]._color, '#ff6b6b');
  assert.strictEqual(r1.ents.length, 0, 'standalone single line must be trimmed/removed in Quick Mode');

  // 2. Intersecting joint lines: trims only clicked half
  const r2 = runTrim(
    [
      { id: 1, type: 'line', x1: 0, y1: 0, x2: 100, y2: 0, layer: '0' },
      { id: 2, type: 'line', x1: 50, y1: -20, x2: 50, y2: 20, layer: '0' },
    ],
    [null, { id: 1, pt: { x: 80, y: 0 } }, null],
  );
  assert.strictEqual(r2.ents.length, 2);
  const trimmed = r2.ents.find((e) => e.id !== 2);
  assert.ok(trimmed && Math.abs(trimmed.x1 - 0) < 1e-6 && Math.abs(trimmed.x2 - 50) < 1e-6, 'intersecting line must trim to joint');

  // 3. Explicit cutting edge selected: non-intersecting line is kept
  const r3 = runTrim(
    [
      { id: 1, type: 'line', x1: 0, y1: 0, x2: 40, y2: 0, layer: '0' },
      { id: 2, type: 'line', x1: 80, y1: -20, x2: 80, y2: 20, layer: '0' },
    ],
    [[2], { id: 1, pt: { x: 20, y: 0 } }, null],
  );
  assert.strictEqual(r3.ents.length, 2, 'explicit cutting edge mode must not remove non-intersecting line');
  assert.ok(r3.logs.some((m) => m.includes('does not intersect')));

  // 4. A cutting edge that is itself trimmed stays a cutting edge (its pieces replace it)
  const r4 = runTrim(
    [
      { id: 1, type: 'line', x1: 0, y1: 0, x2: 100, y2: 0, layer: '0' },
      { id: 2, type: 'line', x1: 30, y1: -50, x2: 30, y2: 50, layer: '0' },
      { id: 3, type: 'line', x1: 70, y1: -50, x2: 70, y2: 50, layer: '0' },
    ],
    [[1, 2, 3], { id: 1, pt: { x: 50, y: 0 } }, { id: 2, pt: { x: 30, y: 25 } }, null],
  );
  const v = r4.ents.find((e) => e.id === 2 || (Math.abs(e.x1 - 30) < 1e-6 && Math.abs(e.x2 - 30) < 1e-6));
  assert.ok(v && Math.abs(Math.max(v.y1, v.y2)) < 1e-6, 'line trimmed at a piece of a trimmed cutting edge');
}

/* ---------- DXF/DWG anonymous block names ---------- */
{
  const d = { entities: [{ id: 1, type: 'insert', name: '*A1', x: 0, y: 0 }], layouts: [], blocks: { '*A1': { base: { x: 0, y: 0 }, ents: [] }, '*U1': { base: { x: 0, y: 0 }, ents: [] }, '*D3': { base: { x: 0, y: 0 }, ents: [] }, PLAIN: { base: { x: 0, y: 0 }, ents: [] } } };
  const o = Ent.safeBlockNames(d);
  assert.deepStrictEqual(Object.keys(o.blocks).sort(), ['*D3', '*U1', '*U2', 'PLAIN'], '*A blocks get a free *U name, valid anonymous names stay');
  assert.strictEqual(o.entities[0].name, '*U2', 'references follow the rename');
}

console.log('cadora-cmds: all assertions passed');
