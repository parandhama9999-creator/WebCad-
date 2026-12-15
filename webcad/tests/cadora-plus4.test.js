/* Node tests for SOLIDEDIT/INTERFERE/surface/mesh helpers, MLEADERSTYLE, TABLESTYLE, FIELD and RECOVER
 * (the OpenCascade parts run in the browser checks). */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

global.window = global;
global.Commands = { defs: {}, aliases: {}, selectObjects: function* (api, prompt) { return yield { type: 'select', prompt }; } };
const doc = { entities: [], layers: [{ name: '0', color: 7 }], layouts: [], blocks: {}, mleaderStyles: {}, tableStyles: {} };
global.WebCAD = { doc, fileName: 'PLATE-01', S: {} };
for (const rel of ['geometry.js', 'mtext.js', 'entities.js', 'cadora-plus4.js']) {
  const full = path.join(__dirname, '..', 'js', rel);
  vm.runInThisContext(fs.readFileSync(full, 'utf8'), { filename: full });
}
Ent.setBlockSource(() => doc.blocks);
Ent.setStyleSource(() => ({ dimStyles: {}, textStyles: {} }));
const A4 = global.CadoraPlus4;

/* ---------- mesh: primitives and Catmull-Clark ---------- */
{
  const box = A4.meshPrimitive('Box', { a: { x: 0, y: 0 }, b: { x: 30, y: 30 }, h: 30 });
  assert.strictEqual(box.f.length, 54, 'mesh box has 3x3 faces per side');
  assert.strictEqual(box.v.length, 56, 'welded box grid has 56 vertices');
  const l1 = A4.catmullClark(box);
  assert.strictEqual(l1.f.length, 216, 'one subdivision level multiplies quads by 4');
  const cornerGap = Math.min(...l1.v.map((p) => p[0] + p[1] + p[2]));
  assert.ok(cornerGap > 1, 'smoothing pulls the corners inwards');
  const e = A4.meshEntity(box, 1);
  assert.ok(e.isMesh && e.smooth === 1 && e.mesh.t.length / 3 === 432, 'mesh entity keeps the base mesh and triangulates the smoothed one');
  const torus = A4.meshPrimitive('Torus', { c: { x: 0, y: 0 }, R: 20, r: 5 });
  assert.strictEqual(torus.f.length, 96, 'torus 12 x 8 quads');
}

/* ---------- multileader style ---------- */
{
  doc.mleaderStyles = { NOTE: { h: 5, arrow: 'dot', asz: 2, ld: 4, frame: true } };
  const pr = Ent.prims({ type: 'leader', pts: [{ x: 0, y: 0 }, { x: 20, y: 20 }], text: 'HOLE', h: 5, mlstyle: 'NOTE' });
  assert.strictEqual(pr.filter((p) => p.k === 'fill').length, 1, 'dot arrowhead');
  assert.ok(pr.filter((p) => p.k === 'seg').length >= 6, 'leader, landing and a 4-sided frame');
  const plain = Ent.prims({ type: 'leader', pts: [{ x: 0, y: 0 }, { x: 20, y: 20 }], text: 'HOLE', h: 5 });
  assert.ok(plain.filter((p) => p.k === 'seg').length < 6, 'leaders without a style draw as before');
}

/* ---------- table style ---------- */
{
  doc.tableStyles = { L: { th: 3, titleScale: 1.5, align: 'left' } };
  const t = { type: 'table', x: 0, y: 0, cols: [40, 40], rows: [8, 7], cells: [['T'], ['a', 'b']], th: 3, titleRow: true, tstyle: 'L' };
  const tx = Ent.prims(t).filter((p) => p.k === 'text');
  assert.deepStrictEqual(tx.map((p) => p.align), ['center', 'left', 'left']);
  assert.ok(Math.abs(tx[0].h - 4.5) < 1e-9 && tx[1].p.x < 5, 'title scale and left margin');
}

/* ---------- FIELD ---------- */
{
  doc.entities = [{ id: 1, type: 'circle', cx: 0, cy: 0, r: 10, layer: '0' }, { id: 2, type: 'pline', closed: true, pts: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 5 }, { x: 0, y: 5 }], layer: '0' }];
  assert.strictEqual(Ent.fieldText({ id: 9, type: 'text', field: { kind: 'area', ref: 1, prefix: 'Area =' } }), 'Area = 314.16');
  assert.strictEqual(Ent.fieldText({ id: 9, type: 'text', field: { kind: 'perimeter', ref: 2 } }), '30');
  assert.strictEqual(Ent.fieldText({ id: 9, type: 'text', field: { kind: 'filename' } }), 'PLATE-01');
  assert.strictEqual(Ent.fieldText({ id: 9, type: 'text', field: { kind: 'area', ref: 77 } }), '####', 'deleted object shows ####');
  doc.layouts = [{ name: 'S-01', sheetNo: 'S-01', sheetTitle: 'Plan', ents: [{ id: 50, type: 'text', field: { kind: 'sheetnumber' } }] }, { name: 'S-02', ents: [] }];
  assert.strictEqual(Ent.fieldText(doc.layouts[0].ents[0]), 'S-01');
  assert.strictEqual(Ent.fieldText({ id: 51, type: 'text', field: { kind: 'sheetcount' } }), '2');
  assert.ok(/^\d\d-\d\d-\d{4}$/.test(Ent.fieldText({ id: 9, type: 'text', field: { kind: 'date' } })));
  const txt = Ent.prims({ id: 9, type: 'text', x: 0, y: 0, h: 2.5, rot: 0, text: '', field: { kind: 'area', ref: 1 } }).filter((p) => p.k === 'text').map((p) => p.s).join('');
  assert.strictEqual(txt, '314.16', 'text prims show the field value');
}

/* ---------- RECOVER ---------- */
{
  const r = A4.repairDXF('0\nSECTION\n2\nENTITIES\nGARBAGE\n0\nLINE\n8\n0\n10\n0\n20\n0\n11\n5\n21\n5\n');
  assert.ok(r.fixed >= 2 && /\n0\nEOF\n$/.test(r.text), 'junk dropped, section and file closed');
  assert.ok(!/GARBAGE/.test(r.text));
  const d = { entities: [{ id: 1, type: 'line', x1: 0, y1: 0, x2: 1, y2: NaN, layer: 'A' }, { id: 1, type: 'circle', cx: 0, cy: 0, r: 5, layer: 'B' }, { id: 3, type: 'insert', name: 'MISSING', x: 0, y: 0 }, { id: 4, type: 'pline', pts: [{ x: 0, y: 0 }] }],
    layers: [{ name: '0' }], layouts: [], blocks: { SELF: { base: { x: 0, y: 0 }, ents: [{ type: 'insert', name: 'SELF', x: 0, y: 0 }] } }, nextId: 2 };
  const fixes = A4.repairDoc(d);
  assert.strictEqual(d.entities.length, 1, 'only the good circle remains');
  assert.ok(d.layers.some((l) => l.name === 'B'), 'missing layer recreated');
  assert.strictEqual(d.blocks.SELF.ents.length, 0, 'self-referencing block cleaned');
  assert.ok(fixes.length >= 4 && d.nextId > d.entities[0].id);
}

console.log('acad4: all assertions passed');
