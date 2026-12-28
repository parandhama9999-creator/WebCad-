// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* DWG codec text-encoding regression tests.
 * Non-ASCII must be escaped only inside group 1/3 text values, by Unicode code point,
 * so names such as a "Ø25" layer stay intact and astral characters are not split into
 * surrogate escapes. Run with: node webcad/tests/dwg-unicode.test.js */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
global.window = global;
const load = (rel) => {
  const full = path.join(ROOT, 'js', rel);
  vm.runInThisContext(fs.readFileSync(full, 'utf8'), { filename: full });
};

(async () => {
  const A = await import('file://' + path.join(ROOT, 'vendor', 'acad-ts', 'acad-ts.min.js'));
  window.__ACAD_TS__ = A;
  load('dwg.js');
  const DWG = vm.runInThisContext('DWG');

  /* ---------- escapeDxfText: every value is plain letters, texts and names alike ---------- */
  const sample = [
    '0', 'SECTION', '2', 'TABLES',
    '0', 'TABLE', '2', 'LAYER',
    '0', 'LAYER', '2', 'Ø25', '70', '0',
    '0', 'ENDTAB', '0', 'ENDSEC',
    '0', 'SECTION', '2', 'ENTITIES',
    '0', 'TEXT', '8', 'Ø25', '1', 'తెలుగు', '3', 'సహాయం', '40', '2.5',
    '0', 'TEXT', '8', 'Ø25', '1', '😀 emoji', '40', '2.5',
    '0', 'ENDSEC', '0', 'EOF',
  ].join('\n');
  const escaped = DWG.escapeDxfText(sample);
  const pairs = [];
  {
    const lines = escaped.split('\n');
    for (let i = 0; i + 1 < lines.length; i += 2) pairs.push([lines[i].trim(), lines[i + 1]]);
  }
  const values = (code) => pairs.filter((p) => p[0] === code).map((p) => p[1]);

  assert.deepStrictEqual(values('2'), ['TABLES', 'LAYER', '\\U+00D825', 'ENTITIES'], 'table names are told by numbers');
  assert.deepStrictEqual(values('8'), ['\\U+00D825', '\\U+00D825'], 'layer names are written like the names in the table');
  assert.ok(escaped.includes('\\U+0C24\\U+0C46'), 'Telugu text is escaped by group 1');
  assert.ok(!escaped.includes('తెలుగు'), 'raw Telugu is removed from group 1');
  assert.ok(values('3').includes('\\U+0C38\\U+0C39\\U+0C3E\\U+0C2F\\U+0C02'), 'group 3 text is escaped');
  assert.ok(values('1').includes('\\U+D83D\\U+DE00 emoji'), 'a letter beyond four digits is written as its two halves, as the format wants it');
  assert.ok(!/[^\x00-\x7f]/.test(escaped), 'nothing beyond plain letters is left');
  assert.deepStrictEqual(values('40'), ['2.5', '2.5'], 'numeric values are untouched');

  /* ---------- fromDXF / dxfAs use the scoped escaping ---------- */
  for (const rel of ['geometry.js', 'mtext.js', 'entities.js', 'io.js', 'dxf2000.js']) load(rel);
  const IO = vm.runInThisContext('IO');
  const doc = {
    currentLayer: 'Ø25', ltScale: 1, annoScale: 1, units: 'mm',
    layers: [
      { name: '0', color: 7, visible: true, locked: false, lt: 'CONTINUOUS', lw: 0.25 },
      { name: 'Ø25', color: 3, visible: true, locked: false, lt: 'CONTINUOUS', lw: 0.25 },
    ],
    textStyles: { Standard: { font: 'Arial', height: 0, width: 1 } },
    dimStyles: {}, blocks: {},
    entities: [{ type: 'text', layer: 'Ø25', x: 0, y: 0, h: 2.5, rot: 0, text: 'తెలుగు 😀', align: 'left', style: 'Standard' }],
    layouts: [],
    dxfMeta: { header: {}, headerCodes: {}, tableHandles: { layer: {}, ltype: {}, style: {}, dimstyle: {}, block: {}, blockRec: {}, appid: {} }, linetypes: {} },
    dxfRaw: { entities: [], paper: [], blocks: {}, objects: [], classes: [], appIds: [] },
  };
  const dxf = IO.toDXF2000(doc);

  const dwg = await DWG.fromDXF(dxf, 'AC1032');
  assert.ok(dwg.length > 1000, 'DWG bytes were written');
  assert.strictEqual(String.fromCharCode(...dwg.slice(0, 6)), 'AC1032', 'DWG version header');

  const back = A.DwgReader.readFromStream(dwg, () => {});
  const parts = [];
  new A.DxfWriter({ write: (s) => parts.push(s) }, back, false).write();
  const out = parts.join('');
  assert.ok(out.includes('తెలుగు'), 'Telugu text survives the DWG round trip');
  assert.ok(out.includes('😀'), 'astral text survives the DWG round trip');

  const dxf12 = await DWG.dxfAs(dxf, 'AC1027');
  assert.ok(typeof dxf12 === 'string' && dxf12.length > 0, 'dxfAs returns DXF text');
  assert.ok(dxf12.includes('తెలుగు') && dxf12.includes('😀'), 'dxfAs keeps the text values');

  console.log('dwg-unicode: all assertions passed');
})().catch((e) => {
  console.error(e && e.stack || e);
  process.exit(1);
});
