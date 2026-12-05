/* Node tests for DXF dimension import and anonymous-block editing primitives. */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

global.window = global;
for (const rel of ['geometry.js', 'mtext.js', 'entities.js', 'io.js', 'dxf2000.js']) {
  const full = path.join(__dirname, '..', 'js', rel);
  vm.runInThisContext(fs.readFileSync(full, 'utf8'), { filename: full });
}

const dxf = [
  '0', 'SECTION', '2', 'TABLES',
  '0', 'TABLE', '2', 'DIMSTYLE',
  '0', 'DIMSTYLE', '2', 'ISO-25', '40', '1', '41', '2.5', '140', '2.5', '144', '1', '271', '2', '77', '1',
  '0', 'DIMSTYLE', '2', 'SCALED2', '40', '1', '41', '2.5', '140', '2.5', '144', '2', '271', '2', '77', '1',
  '0', 'DIMSTYLE', '2', 'NEGLFAC', '40', '1', '41', '2.5', '140', '2.5', '144', '-50', '271', '2', '77', '1',
  '0', 'ENDTAB',
  '0', 'ENDSEC',
  '0', 'SECTION', '2', 'BLOCKS',
  '0', 'BLOCK', '2', '*D1', '70', '1', '10', '0', '20', '0',
  '0', 'LINE', '8', '0', '10', '0', '20', '0', '11', '0', '21', '10',
  '0', 'MTEXT', '8', '0', '10', '50', '20', '11', '40', '2.5', '1', '\\A1;100',
  '0', 'ENDBLK',
  '0', 'BLOCK', '2', '*D2', '70', '1', '10', '0', '20', '0',
  '0', 'ARC', '8', '0', '10', '0', '20', '0', '40', '30', '50', '0', '51', '90',
  '0', 'MTEXT', '8', '0', '10', '20', '20', '20', '40', '2.5', '1', '\\A1;47.12',
  '0', 'ENDBLK',
  '0', 'ENDSEC',
  '0', 'SECTION', '2', 'ENTITIES',
  // 1. Linear horizontal dim
  '0', 'DIMENSION', '2', '*D1', '8', '0', '10', '100', '20', '10', '11', '50', '21', '11', '70', '32', '1', '', '3', 'ISO-25', '42', '100',
  '13', '0', '23', '0', '14', '100', '24', '0',
  // 2. Linear dim whose DXF group 42 includes DIMLFAC=2
  '0', 'DIMENSION', '2', '*D1', '8', '0', '10', '100', '20', '10', '11', '50', '21', '11', '70', '32', '1', '', '3', 'SCALED2', '42', '200',
  '13', '0', '23', '0', '14', '100', '24', '0',
  // 3. Radial dim far from origin with default group 11=(0,0) and bit 128 unset
  '0', 'DIMENSION', '2', '*D1', '8', '0', '10', '1000', '20', '1000', '11', '0', '21', '0', '70', '36', '1', '', '3', 'ISO-25', '42', '25',
  '15', '1025', '25', '1000',
  // 4. Negative DIMLFAC style must normalize to positive factor (1)
  '0', 'DIMENSION', '2', '*D1', '8', '0', '10', '100', '20', '10', '11', '50', '21', '11', '70', '32', '1', '', '3', 'NEGLFAC', '42', '100',
  '13', '0', '23', '0', '14', '100', '24', '0',
  // 5. ARC_DIMENSION falls back to anonymous *D2 block insert
  '0', 'ARC_DIMENSION', '2', '*D2', '8', '0', '10', '20', '20', '20', '11', '20', '21', '20', '70', '37', '1', '', '3', 'ISO-25', '42', '47.12',
  '0', 'ENDSEC',
  '0', 'EOF',
].join('\n');

const res = IO.fromDXF(dxf);
Ent.setBlockSource(() => res.blocks);
Ent.setStyleSource(() => ({ dimStyles: res.dimStyles, textStyles: {} }));

assert.strictEqual(res.entities.length, 5, 'expected 5 imported entities');

const [dLin, dScaled, dRad, dNegLfac, dArcBlk] = res.entities;

assert.strictEqual(dLin.type, 'dim', 'linear dimension must parse as editable dim');
assert.strictEqual(dScaled.type, 'dim', 'DIMLFAC-scaled dimension must parse as editable dim');
assert.strictEqual(Ent.dimLabel(dScaled), '200.00');

assert.strictEqual(dRad.type, 'dim', 'radial dimension must parse as editable dim');
assert.strictEqual(dRad.ox, 1025, 'unset radial 11=(0,0) must not pull text position to origin');
assert.strictEqual(dRad.oy, 1000);

assert.strictEqual(dNegLfac.type, 'dim');
assert.strictEqual(Ent.dimLabel(dNegLfac), '100.00', 'negative DIMLFAC must not produce negative label');

/* Text override editing on parsed dim */
const edited = Ent.clone(dLin);
edited.text = '125 TYP';
assert.strictEqual(Ent.dimLabel(edited), '125 TYP');
edited.text = '';
assert.strictEqual(Ent.dimLabel(edited), '100.00');

/* Text primitive for linear dim sits at midpoint, not endpoint ox=100 */
const tp = Ent.prims(dLin).find((pr) => pr.k === 'text');
assert.ok(tp, 'dim must emit a text primitive');
assert.ok(tp.p.x > 40 && tp.p.x < 60, `expected dim text near midpoint x=50 (not ox=100), got ${tp.p.x}`);

/* Anonymous *D2 block insert preserves its MTEXT child and transforms cleanly */
assert.strictEqual(dArcBlk.type, 'insert');
assert.strictEqual(dArcBlk.name, '*D2');
const blk = res.blocks['*D2'];
assert.ok(blk && blk.ents.length === 2, '*D2 block must be retained');
const m = Ent.insertMatrix(dArcBlk, blk.base || { x: 0, y: 0 });
const worldMtext = Ent.transform(blk.ents[1], m);
assert.strictEqual(worldMtext.type, 'mtext');
assert.ok(Ent.hitDist(worldMtext, { x: 20, y: 20 }, 1) <= 1, 'transformed MTEXT inside *D2 must be pickable');

/* Empty TEXT entities and blocks without .base must export via DXF2000 without throwing */
const emptyTextDoc = {
  layers: [{ name: '0', visible: true, locked: false, color: 7 }],
  entities: [
    { id: 100, type: 'text', x: 10, y: 20, h: 3, rot: 0, text: '', align: 'left', layer: '0' },
    { id: 101, type: 'text', x: 10, y: 30, h: 3, rot: 0, text: 'CENTERED', align: 'center', layer: '0' },
    { id: 102, type: 'insert', name: 'NOBASE', x: 5, y: 5, sx: 1, sy: 1, rot: 0, layer: '0' },
  ],
  blocks: {
    NOBASE: { ents: [{ type: 'attdef', x: 0, y: 0, h: 2, tag: 'T', def: 'v', layer: '0' }] },
  },
  dimStyles: res.dimStyles,
  textStyles: { Standard: { font: 'Arial', height: 0, width: 1 } },
  currentLayer: '0',
};
const exportedDxf = IO.toDXF2000(emptyTextDoc);
assert.ok(exportedDxf.includes('CENTERED'), 'DXF2000 export should succeed with empty TEXT and block without base');

/* AutoCAD MTEXT with \pxqc; inside a top-left box (71=1, w=100) and TEXT with vertical alignment (72=0, 73=2) */
const acadTextDxf = [
  '0', 'SECTION', '2', 'ENTITIES',
  '0', 'MTEXT', '8', '0', '10', '50', '20', '20', '40', '5', '41', '100', '71', '1',
  '1', '{\\pxqc;\\fArial|b1|i0|c0|p34;TAD\\PAEROSPACE}',
  '0', 'TEXT', '8', '0', '10', '0', '20', '0', '11', '200', '21', '150', '40', '4', '72', '0', '73', '2', '1', 'TITLE',
  '0', 'ENDSEC', '0', 'EOF',
].join('\n');
const importedText = IO.fromDXF(acadTextDxf);
assert.strictEqual(importedText.entities.length, 2);
assert.strictEqual(importedText.entities[0].align, 'center', '\\pxqc; inside MTEXT box must resolve to center');
assert.strictEqual(MText.plain(importedText.entities[0].text), 'TAD\nAEROSPACE');
assert.ok(importedText.entities[1].x === 200, `Left-Middle TEXT (72=0, 73=2) must use group 11/21 x=200, got ${importedText.entities[1].x}`);

/* Per-dimension overrides on dimStyleOf / dimLabel / dimPrims */
const ovDim = {
  type: 'dim', dimstyle: 'Standard', x1: 0, y1: 0, x2: 50, y2: 0, ox: 25, oy: -12, rot: 0,
  h: 6, asz: 4, arrow: 'oblique', exo: 1.5, exe: 2.5, dec: 3, prefix: 'Ø', suffix: ' mm', lfac: 2, scale: 1.5, tad: 'centered',
};
const ovStyle = Ent.dimStyleOf(ovDim);
assert.strictEqual(ovStyle.txt, 9);
assert.strictEqual(ovStyle.asz, 6);
assert.strictEqual(ovStyle.exo, 2.25);
assert.strictEqual(ovStyle.exe, 3.75);
assert.strictEqual(ovStyle.dec, 3);
assert.strictEqual(ovStyle.arrow, 'oblique');
assert.strictEqual(ovStyle.tad, 'centered');
assert.strictEqual(ovStyle.lfac, 2);
assert.strictEqual(Ent.dimLabel(ovDim), 'Ø100.000 mm');
const ovPrims = Ent.prims(ovDim);
assert.strictEqual(ovPrims.filter((p) => p.k === 'text').map((p) => p.s).join(''), 'Ø100.000 mm');
assert.strictEqual(ovPrims.find((p) => p.k === 'text').h, 9);

/* Patterned hatch hitDist must succeed anywhere inside the hatch boundary (not only stripes) */
const patHatch = { type: 'hatch', pattern: 'ANSI31', scale: 50, angle: 0, loops: [[{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }]] };
assert.ok(Ent.hitDist(patHatch, { x: 50, y: 50 }, 5) < 5, 'clicking/dblclicking inside large-scale patterned hatch must hit');
assert.ok(Ent.hitDist(patHatch, { x: 200, y: 200 }, 5) > 5, 'point outside hatch boundary must miss');

/* Built-in DWG <-> DXF conversion via dwg.js + acad-ts (MIT) */
(async () => {
  global.__ACAD_TS__ = await import(path.join(__dirname, '..', 'vendor', 'acad-ts', 'acad-ts.min.js'));
  const dwgFull = path.join(__dirname, '..', 'js', 'dwg.js');
  vm.runInThisContext(fs.readFileSync(dwgFull, 'utf8'), { filename: dwgFull });
  const dwgBytes = await DWG.fromDXF(exportedDxf, 'AC1032');
  assert.ok(dwgBytes instanceof Uint8Array && dwgBytes.length > 100);
  assert.strictEqual(DWG.version(dwgBytes), 'AutoCAD 2018+');
  const roundtripDxf = await DWG.toDXF(dwgBytes);
  const re = IO.fromDXF(roundtripDxf);
  assert.ok(re.entities.some((e) => e.type === 'text' && e.text === 'CENTERED'), 'built-in DWG roundtrip must preserve entities');
  console.log('dim-edit: all assertions passed');
})().catch((e) => { console.error(e); process.exit(1); });
