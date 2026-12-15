/* Node tests for AutoCAD-style blocks & tolerance:
   dimensional tolerance labels (symmetric/limits/basic), GD&T gdtol/datum entities,
   DXF DIMTP/DIMTM/DIMTOL import+export, BLOCK modes, PURGE, TOLERANCE/DATUM/DIMTOL/BATTMAN commands. */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

global.window = global;
for (const rel of ['geometry.js', 'mtext.js', 'entities.js', 'io.js', 'dxf2000.js', 'commands.js']) {
  const full = path.join(__dirname, '..', 'js', rel);
  vm.runInThisContext(fs.readFileSync(full, 'utf8'), { filename: full });
}
vm.runInThisContext('global.Commands = Commands;');
for (const rel of ['cadora-plus.js']) {
  const full = path.join(__dirname, '..', 'js', rel);
  vm.runInThisContext(fs.readFileSync(full, 'utf8'), { filename: full });
}

const P = (x, y) => ({ x, y });

/* ---------- dimensional tolerance labels ---------- */
Ent.setStyleSource(() => ({
  dimStyles: {
    TOL: { txt: 2.5, asz: 2.5, exo: 0.625, exe: 1.25, dec: 2, prefix: '', suffix: '', scale: 1, tstyle: 'Standard', tad: 'above', lfac: 1, tolMode: 'symmetric', tolUpper: 0.05, tolLower: 0.05, tolFac: 1, tolDec: null },
  },
  textStyles: {},
}));
const mkDim = (extra) => Object.assign({ type: 'dim', x1: 0, y1: 0, x2: 100, y2: 0, ox: 50, oy: -10, rot: 0, dimstyle: 'TOL' }, extra || {});

assert.strictEqual(Ent.dimLabel(mkDim()), '100.00 ±0.05', 'symmetric tolerance from style');
assert.strictEqual(Ent.dimLabel(mkDim({ tolMode: 'deviation', tolUpper: 0.1, tolLower: 0.02 })), '100.00 +0.10/-0.02', 'deviation tolerance override');
assert.strictEqual(Ent.dimLabel(mkDim({ tolMode: 'limits', tolUpper: 0.1, tolLower: 0.02 })), '100.10/99.98', 'limits (AutoCAD DIMLIM): largest over smallest instead of the measurement');
assert.ok(/^\{\\H1\.428\d*x;\\S100\.10\^99\.98;\}$/.test(Ent.dimLabel(mkDim({ tolMode: 'limits', tolUpper: 0.1, tolLower: 0.02 }), null, true)), 'limits are drawn stacked (largest on top) at DIMTFAC');
assert.strictEqual(Ent.dimLabel(mkDim({ tolMode: 'basic' })), '(100.00)', 'basic (parenthesised) dimension');
assert.strictEqual(Ent.dimLabel(mkDim({ tolMode: '' })), '100.00', 'no tolerance');
assert.strictEqual(Ent.dimLabel(mkDim({ text: '<> TYP' })), '100.00 ±0.05 TYP', 'tolerance substituted into <> text override');
assert.strictEqual(Ent.dimLabel(mkDim({ text: 'FIXED' })), 'FIXED', 'full text override without <> has no tolerance');
assert.deepStrictEqual(
  (() => { const t = Ent.dimTolerance(mkDim({ tolMode: 'deviation', tolUpper: 0.1, tolLower: 0.02 })); return [t.mode, t.upper, t.lower, t.suffix]; })(),
  ['deviation', 0.1, 0.02, ' +0.10/-0.02'], 'dimTolerance fields');
assert.ok(Ent.prims(mkDim()).some((pr) => pr.k === 'text' && pr.s.includes('±0.05')), 'tolerance must be drawn in the dimension text prims');

/* ---------- GD&T feature control frame (gdtol) ---------- */
{
  const g = { type: 'gdtol', x: 0, y: 0, h: 5, rot: 0, sym: 'Position', tol: '0.05', dia: true, mat: 'M', datums: ['A', 'B'] };
  const pr = Ent.prims(g);
  const texts = pr.filter((q) => q.k === 'text').map((q) => q.s);
  assert.ok(texts.includes('Ø0.05 Ⓜ'), 'tolerance cell shows diameter + MMC modifiers, got: ' + texts.join('|'));
  assert.ok(texts.includes('A') && texts.includes('B'), 'datum cells drawn');
  assert.ok(pr.filter((q) => q.k === 'seg').length >= 9, 'frame rectangle + dividers + symbol drawn');
  assert.ok(pr.some((q) => q.k === 'circ'), 'Position symbol drawn');
  const bb = Ent.bbox(g);
  assert.ok(bb.x2 - bb.x1 > 20 && bb.y1 === -2.5 && bb.y2 > 2.5, 'frame bbox sane (glyphs may rise above the frame): ' + JSON.stringify(bb));
  assert.strictEqual(Ent.hitDist(g, P(0, -2.5), 1), 0, 'hit on frame corner');
  const moved = Ent.transform(g, G.mTranslate(10, 20));
  const bb2 = Ent.bbox(moved);
  assert.strictEqual(bb2.x1, 10); assert.strictEqual(bb2.y1, 17.5);
  const parts = Ent.explode(g);
  assert.ok(parts && parts.some((e) => e.type === 'text') && parts.some((e) => e.type === 'line'), 'gdtol explodes to lines/text');
  const lg = { ...g, leader: { x: -20, y: 0 } };
  const lpr = Ent.prims(lg);
  assert.ok(lpr.some((q) => q.k === 'seg' && q.a.x === 0 && q.b.x === -20), 'leader line from frame to feature');
}

/* ---------- datum feature symbol ---------- */
{
  const d = { type: 'datum', x: 0, y: 0, h: 5, rot: 0, letter: 'A' };
  const pr = Ent.prims(d);
  assert.ok(pr.some((q) => q.k === 'tri'), 'filled datum triangle drawn');
  assert.ok(pr.filter((q) => q.k === 'text').some((q) => q.s === 'A'), 'datum letter drawn');
  const bb = Ent.bbox(d);
  assert.ok(bb.x2 - bb.x1 > 10, 'datum symbol bbox sane');
}

/* ---------- block reference helpers (PURGE / WBLOCK) ---------- */
{
  const blocks = {
    A: { base: P(0, 0), ents: [{ type: 'insert', name: 'B' }] },
    B: { base: P(0, 0), ents: [{ type: 'line', x1: 0, y1: 0, x2: 1, y2: 1 }] },
    C: { base: P(0, 0), ents: [] },
  };
  const used = Ent.referencedBlocks(blocks, [[{ type: 'insert', name: 'A' }]]);
  assert.ok(used.has('A') && used.has('B') && !used.has('C'), 'transitive referenced blocks');
  const collected = Ent.collectBlockDefs(blocks, [[{ type: 'insert', name: 'A' }]]);
  assert.deepStrictEqual(Object.keys(collected).sort(), ['A', 'B']);
  collected.A.ents.push({ type: 'line' });
  assert.strictEqual(blocks.A.ents.length, 1, 'collectBlockDefs deep-clones');
}

/* ---------- DXF tolerance import (DIMSTYLE codes 47/48/71/72/146/272) ---------- */
{
  const dxf = [
    '0', 'SECTION', '2', 'TABLES',
    '0', 'TABLE', '2', 'DIMSTYLE',
    '0', 'DIMSTYLE', '2', 'TOLST', '40', '1', '41', '2.5', '47', '0.15', '48', '0.05', '71', '1', '72', '1', '140', '2.5', '144', '1', '146', '0.8', '271', '2', '272', '3', '77', '1',
    '0', 'ENDTAB',
    '0', 'ENDSEC',
    '0', 'SECTION', '2', 'BLOCKS',
    '0', 'BLOCK', '2', '*D1', '70', '1', '10', '0', '20', '0',
    '0', 'LINE', '8', '0', '10', '0', '20', '0', '11', '0', '21', '10',
    '0', 'MTEXT', '8', '0', '10', '50', '20', '11', '40', '2.5', '1', '\\A1;100',
    '0', 'ENDBLK',
    '0', 'ENDSEC',
    '0', 'SECTION', '2', 'ENTITIES',
    '0', 'DIMENSION', '2', '*D1', '8', '0', '10', '100', '20', '10', '11', '50', '21', '11', '70', '32', '1', '', '3', 'TOLST', '42', '100',
    '13', '0', '23', '0', '14', '100', '24', '0',
    '0', 'ENDSEC',
    '0', 'EOF',
  ].join('\n');
  const res = IO.fromDXF(dxf);
  const st = res.dimStyles.TOLST;
  assert.ok(st, 'TOLST dim style imported');
  assert.strictEqual(st.tolMode, 'limits', 'DIMLIM=1 imports as limits');
  assert.strictEqual(st.tolUpper, 0.15); assert.strictEqual(st.tolLower, 0.05);
  assert.strictEqual(st.tolDec, 3); assert.strictEqual(st.tolFac, 0.8);
  Ent.setStyleSource(() => ({ dimStyles: res.dimStyles, textStyles: {} }));
  Ent.setBlockSource(() => res.blocks);
  const dim = res.entities.find((e) => e.type === 'dim');
  assert.ok(dim, 'dimension imported as editable dim');
  assert.strictEqual(Ent.dimLabel(dim), '100.15/99.95', 'imported limits (DIMLIM) show the largest and smallest size');
}

/* ---------- DXF tolerance export ---------- */
{
  const style = { txt: 2.5, asz: 2.5, exo: 0.625, exe: 1.25, dec: 2, prefix: '', suffix: '', scale: 1, tstyle: 'Standard', tad: 'above', lfac: 1, tolMode: 'limits', tolUpper: 0.1, tolLower: 0.02, tolFac: 0.8, tolDec: 2 };
  const doc = {
    layers: [{ name: '0', color: 7, visible: true, locked: false, lt: 'CONTINUOUS' }],
    entities: [{ type: 'dim', x1: 0, y1: 0, x2: 100, y2: 0, ox: 50, oy: -10, rot: 0, dimstyle: 'Standard' }],
    blocks: {}, currentLayer: '0', layouts: [], constraints: [], params: [], groups: {},
    dimStyles: { Standard: style },
    textStyles: { Standard: { font: 'Arial', height: 0, width: 1 } },
    annoScale: 1,
  };
  Ent.setStyleSource(() => ({ dimStyles: doc.dimStyles, textStyles: doc.textStyles }));
  Ent.setBlockSource(() => doc.blocks);
  const out2000 = IO.toDXF2000(doc);
  const lines2000 = out2000.split(/\r?\n/).map((x) => x.trim());
  const hasPair = (arr, code, val) => arr.some((x, i) => x === code && arr[i + 1] === val);
  assert.ok(hasPair(lines2000, '47', '0.1'), 'DXF2000 DIMSTYLE writes DIMTP (47)');
  assert.ok(hasPair(lines2000, '48', '0.02'), 'DXF2000 DIMSTYLE writes DIMTM (48)');
  assert.ok(hasPair(lines2000, '72', '1'), 'DXF2000 DIMSTYLE writes DIMLIM (72)');
  const outR12 = IO.toDXF(doc);
  for (const v of ['$DIMTOL', '$DIMLIM', '$DIMTP', '$DIMTM', '$DIMTFAC', '$DIMTDEC']) assert.ok(outR12.includes(v), 'R12 header writes ' + v);
}

/* ---------- command harness ---------- */
function makeEnv(entities, blocks) {
  let nextId = 1;
  const doc = {
    entities: entities.map((e) => ({ ...e, id: nextId++ })),
    layers: [{ name: '0', visible: true, locked: false, color: 7, lt: 'CONTINUOUS' }],
    layouts: [],
    blocks: blocks || {},
    currentLayer: '0',
    annoScale: 1,
    textStyles: { Standard: { font: 'Arial', height: 0, width: 1 } },
    dimStyles: { Standard: { txt: 2.5, asz: 2.5, dec: 2, scale: 1, tstyle: 'Standard', tad: 'above', lfac: 1, tolMode: '', tolUpper: 0, tolLower: 0, tolFac: 1, tolDec: null } },
    groups: {},
  };
  global.WebCAD = { doc, refreshAll() {}, S: { dimStyle: 'Standard', textStyle: 'Standard', textHeight: 2.5 } };
  Ent.setBlockSource(() => doc.blocks);
  Ent.setStyleSource(() => ({ dimStyles: doc.dimStyles, textStyles: doc.textStyles }));
  const api = {
    S: global.WebCAD.S,
    preview: null,
    allEntities: () => doc.entities,
    allLayers: () => doc.layers,
    currentLayer: () => doc.currentLayer,
    setCurrentLayer: (n) => { doc.currentLayer = n; },
    layer: (n) => doc.layers.find((l) => l.name === n),
    layerExists: (n) => doc.layers.some((l) => l.name === n),
    removeLayers: (names) => { doc.layers = doc.layers.filter((l) => !names.includes(l.name)); },
    get: (id) => { const e = doc.entities.find((x) => x.id === id); return e ? Ent.clone(e) : e; },
    add: (e) => { const t = { ...e, id: nextId++ }; if (!t.layer) t.layer = doc.currentLayer; doc.entities.push(t); return t; },
    replace: (id, e) => { const i = doc.entities.findIndex((x) => x.id === id); if (i >= 0) doc.entities[i] = { ...e, id }; },
    remove: (id) => { doc.entities = doc.entities.filter((x) => x.id !== id); },
    blocks: () => doc.blocks,
    defineBlock: (name, def) => { doc.blocks = { ...doc.blocks, [name]: def }; },
    groups: () => doc.groups,
    setGroup: (name, ids) => { doc.groups[name] = ids; },
    markDirty: () => {},
    editable: () => true,
    log: () => {},
  };
  return { doc, api };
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

/* TOLERANCE creates a single gdtol entity */
{
  const { doc, api } = makeEnv([]);
  runCmd('TOLERANCE', api, [{ option: 'Position' }, '%%c0.05', { option: 'Maximum' }, 'A B', { option: 'NoLeader' }, P(10, 20)]);
  const g = doc.entities[doc.entities.length - 1];
  assert.strictEqual(g.type, 'gdtol');
  assert.strictEqual(g.sym, 'Position');
  assert.strictEqual(g.tol, '0.05');
  assert.strictEqual(g.dia, true, '%%c prefix sets diameter symbol');
  assert.strictEqual(g.mat, 'M');
  assert.deepStrictEqual(g.datums, ['A', 'B']);
  assert.strictEqual(g.x, 10); assert.strictEqual(g.y, 20);
}
/* DATUM creates a datum entity */
{
  const { doc, api } = makeEnv([]);
  runCmd('DATUM', api, ['B', { option: 'NoLeader' }, P(5, 5)]);
  const d = doc.entities[doc.entities.length - 1];
  assert.strictEqual(d.type, 'datum');
  assert.strictEqual(d.letter, 'B');
}
/* DIMTOL sets tolerance overrides */
{
  const { doc, api } = makeEnv([{ type: 'dim', x1: 0, y1: 0, x2: 50, y2: 0, ox: 25, oy: -8, rot: 0 }]);
  const id = doc.entities[0].id;
  runCmd('DIMTOL', api, [[id], { option: 'Limits' }, 0.1, 0.02]);
  assert.strictEqual(doc.entities[0].tolMode, 'limits');
  assert.strictEqual(doc.entities[0].tolUpper, 0.1);
  assert.strictEqual(doc.entities[0].tolLower, 0.02);
  runCmd('DIMINSPECT', api, [{ id, pt: P(0, 0) }]);
}
/* BLOCK modes: Convert (default behaviour) and Retain */
{
  const { doc, api } = makeEnv([{ type: 'line', x1: 0, y1: 0, x2: 10, y2: 0 }]);
  const lineId = doc.entities[0].id;
  runCmd('BLOCK', api, ['BLK1', { option: 'Convert' }, P(0, 0), [lineId]]);
  assert.ok(doc.blocks.BLK1 && doc.blocks.BLK1.ents.length === 1, 'BLOCK defines the block');
  assert.ok(!doc.entities.some((e) => e.type === 'line'), 'Convert removes source objects');
  assert.ok(doc.entities.some((e) => e.type === 'insert' && e.name === 'BLK1'), 'Convert inserts a reference');
}
{
  const { doc, api } = makeEnv([{ type: 'line', x1: 0, y1: 0, x2: 10, y2: 0 }]);
  const lineId = doc.entities[0].id;
  runCmd('BLOCK', api, ['BLK2', { option: 'Retain' }, P(0, 0), [lineId]]);
  assert.ok(doc.blocks.BLK2, 'Retain defines the block');
  assert.ok(doc.entities.some((e) => e.type === 'line'), 'Retain keeps source objects');
  assert.ok(!doc.entities.some((e) => e.type === 'insert'), 'Retain inserts nothing');
}
/* PURGE removes unused blocks, layers and styles (but keeps used ones) */
{
  const blocks = {
    USED: { base: P(0, 0), ents: [{ type: 'circle', cx: 0, cy: 0, r: 1, layer: 'KEEP_L' }] },
    UNUSED: { base: P(0, 0), ents: [] },
  };
  const { doc, api } = makeEnv([
    { type: 'insert', name: 'USED', x: 0, y: 0, sx: 1, sy: 1, rot: 0 },
    { type: 'text', x: 0, y: 0, h: 2.5, text: 'hi', style: 'USED_T' },
  ], blocks);
  doc.layers.push({ name: 'KEEP_L', color: 7 }, { name: 'DEAD_L', color: 7 }, { name: 'DEAD2_L', color: 7 });
  doc.entities[0].layer = 'KEEP_L';
  doc.textStyles.USED_T = { font: 'Arial', height: 0, width: 1 };
  doc.textStyles.DEAD_T = { font: 'Arial', height: 0, width: 1 };
  doc.dimStyles.DEAD_D = { txt: 2.5, asz: 2.5, dec: 2, scale: 1, tstyle: 'Standard', tad: 'above', lfac: 1 };
  runCmd('PURGE', api, [{ option: 'All' }, { option: 'Yes' }]);
  assert.ok(doc.blocks.USED && !doc.blocks.UNUSED, 'PURGE removed only the unused block');
  assert.ok(doc.layers.some((l) => l.name === 'KEEP_L') && !doc.layers.some((l) => l.name === 'DEAD_L'), 'PURGE removed only unused layers');
  assert.ok(doc.textStyles.USED_T && !doc.textStyles.DEAD_T, 'PURGE removed only unused text styles');
  assert.ok(!doc.dimStyles.DEAD_D && doc.dimStyles.Standard, 'PURGE removed only unused dim styles');
}
/* BATTMAN adds an attribute definition and syncs references */
{
  const blocks = { BLK: { base: P(0, 0), ents: [] } };
  const { doc, api } = makeEnv([{ type: 'insert', name: 'BLK', x: 0, y: 0, sx: 1, sy: 1, rot: 0, attribs: {} }], blocks);
  runCmd('BATTMAN', api, ['BLK', { option: 'Add' }, 'PARTNO', 'Part number', 'PN-1', P(1, 2), { option: 'Exit' }]);
  const ad = doc.blocks.BLK.ents.find((e) => e.type === 'attdef');
  assert.ok(ad && ad.tag === 'PARTNO' && ad.def === 'PN-1', 'BATTMAN added the attribute definition');
  assert.strictEqual(doc.entities[0].attribs.PARTNO, 'PN-1', 'references synced with the new default');
}

console.log('ALL BLOCK & TOLERANCE TESTS PASS');
