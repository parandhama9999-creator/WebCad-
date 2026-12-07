// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
/* DWG re-save + proxy graphics regression tests.
 * 1. A drawing opened from DXF/DWG carries its LAYOUT objects and ACAD_LAYOUT dictionary
 *    in doc.dxfRaw. Those point at block records that are rebuilt with new handles on
 *    save, so they must not be passed through again (the DWG writer then found no
 *    viewports and every re-save failed).
 * 2. Objects kept verbatim (MLINE, 3DFACE, WIPEOUT, MULTILEADER, TOLERANCE, TABLE) get
 *    display-only graphics, and are still written back unchanged.
 * Run with: node webcad/tests/dwg-layout-proxy.test.js */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
global.window = global;
const load = (rel) => { const full = path.join(ROOT, 'js', rel); vm.runInThisContext(fs.readFileSync(full, 'utf8'), { filename: full }); };
for (const rel of ['geometry.js', 'mtext.js', 'entities.js', 'io.js', 'dxf2000.js', 'dxfproxy.js']) load(rel);

const P = (x, y) => ({ x, y });
const baseDoc = () => ({
  currentLayer: '0', ltScale: 1, annoScale: 1, units: 'mm',
  layers: [{ name: '0', color: 7, visible: true, locked: false, lt: 'CONTINUOUS', lw: 0.25 }],
  textStyles: { Standard: { font: 'Arial', height: 0, width: 1 } },
  dimStyles: {}, blocks: {},
  entities: [{ id: 1, type: 'line', layer: '0', x1: 0, y1: 0, x2: 10, y2: 5 }],
  layouts: [{ name: 'Layout1', ents: [] }], nextId: 2,
});

/* foreign records as the DXF reader keeps them */
const rec = (type, groups) => ({ type, groups: groups.map(([c, v]) => [c, String(v)]) });
const proxies = [
  rec('MLINE', [[8, '0'], [2, 'STANDARD'], [40, 1], [70, 0], [71, 1], [72, 2], [73, 2], [10, 0], [20, 0], [30, 0],
    [11, 0], [21, 0], [31, 0], [12, 1], [22, 0], [32, 0], [13, 0], [23, 1], [33, 0], [74, 2], [41, 0.5], [41, 0], [75, 0], [74, 2], [41, -0.5], [41, 0], [75, 0],
    [11, 10], [21, 0], [31, 0], [12, 1], [22, 0], [32, 0], [13, 0], [23, 1], [33, 0], [74, 2], [41, 0.5], [41, 0], [75, 0], [74, 2], [41, -0.5], [41, 0], [75, 0]]),
  rec('3DFACE', [[8, '0'], [10, 0], [20, 0], [30, 0], [11, 4], [21, 0], [31, 0], [12, 4], [22, 3], [32, 0], [13, 0], [23, 3], [33, 0], [70, 2]]),
  rec('WIPEOUT', [[8, '0'], [10, 0], [20, 0], [30, 0], [11, 2], [21, 0], [31, 0], [12, 0], [22, 1], [32, 0], [13, 1], [23, 1], [71, 1], [91, 2], [14, -0.5], [24, -0.5], [14, 0.5], [24, 0.5]]),
  rec('TOLERANCE', [[8, '0'], [10, 5], [20, 5], [30, 0], [1, '{\\Fgdt;j}%%v0.1%%vA'], [11, 1], [21, 0], [31, 0]]),
  rec('MULTILEADER', [[8, '0'], [300, 'CONTEXT_DATA{'], [41, 2], [304, 'NOTE'], [12, 20], [22, 20], [302, 'LEADER{'], [10, 18], [20, 18], [11, 1], [21, 0], [40, 2],
    [304, 'LEADER_LINE{'], [10, 10], [20, 10], [305, '}'], [303, '}'], [301, '}']]),
];

(async () => {
  /* ---------- proxy graphics ---------- */
  const out = DxfProxy.ents(proxies, baseDoc());
  const by = (t) => out.filter((e) => e.type === t);
  assert.ok(out.every((e) => e._proxy), 'proxy entities are flagged');
  // MLINE: two offset lines at y = ±0.5 plus two end caps
  const mlPl = by('pline').filter((e) => e.pts.length === 2 && e.pts[0].x === 0 && e.pts[1].x === 10);
  assert.deepStrictEqual(mlPl.map((e) => e.pts[0].y).sort(), [-0.5, 0.5], 'MLINE elements follow their miter offsets');
  // 3DFACE with edge 2 invisible -> 3 visible edges
  const faceEdges = by('line').filter((e) => Math.max(e.x1, e.x2) <= 4 && Math.max(e.y1, e.y2) <= 3 && !(e.x1 === 0 && e.x2 === 0 && e.y2 === 0.5));
  assert.ok(faceEdges.length >= 3, '3DFACE draws its visible edges');
  assert.ok(!by('line').some((e) => e.x1 === 4 && e.y1 === 0 && e.x2 === 4 && e.y2 === 3), 'invisible 3DFACE edge is skipped');
  // WIPEOUT frame: 2 x 1 rectangle from the insertion point
  const wf = by('pline').find((e) => e.closed && e.pts.length === 4);
  assert.ok(wf, 'WIPEOUT frame drawn');
  const xs = wf.pts.map((p) => p.x), ys = wf.pts.map((p) => p.y);
  assert.ok(Math.abs(Math.min(...xs)) < 1e-9 && Math.abs(Math.max(...xs) - 2) < 1e-9 && Math.abs(Math.min(...ys)) < 1e-9 && Math.abs(Math.max(...ys) - 1) < 1e-9, 'WIPEOUT frame in world units');
  const texts = by('text').map((t) => t.text);
  assert.ok(texts.some((t) => t.startsWith('⌖') && t.includes('0.1')), 'TOLERANCE shows the GD&T position symbol and value: ' + texts);
  assert.ok(texts.includes('NOTE'), 'MULTILEADER text');
  assert.ok(by('pline').some((e) => e.pts.length === 2 && e.pts[0].x === 10 && e.pts[1].x === 18), 'MULTILEADER leader line ends at the landing');
  assert.ok(by('line').some((e) => e.x1 === 18 && e.x2 === 20), 'MULTILEADER dogleg');
  assert.strictEqual(DxfProxy.ents(proxies, baseDoc()), out, 'graphics are cached per raw list');

  /* ---------- DWG open -> save: foreign records kept, stale layouts dropped ---------- */
  const A = await import('file://' + path.join(ROOT, 'vendor', 'acad-ts', 'acad-ts.min.js'));
  window.__ACAD_TS__ = A;
  load('dwg.js');
  const DWG = vm.runInThisContext('DWG');
  // what the reader keeps from a file made by another program: root dictionary ->
  // ACAD_LAYOUT dictionary -> LAYOUT pointing at that file's own block records
  const objects = [
    rec('DICTIONARY', [[5, 'C'], [330, 0], [100, 'AcDbDictionary'], [281, 1], [3, 'ACAD_LAYOUT'], [350, 'AA']]),
    rec('DICTIONARY', [[5, 'AA'], [330, 'C'], [100, 'AcDbDictionary'], [281, 1], [3, 'Model'], [350, 'AB'], [3, 'Sheet A'], [350, 'AD']]),
    rec('LAYOUT', [[5, 'AB'], [330, 'AA'], [100, 'AcDbPlotSettings'], [1, ''], [100, 'AcDbLayout'], [1, 'Model'], [70, 1], [71, 0], [330, 'DEAD']]),
    rec('LAYOUT', [[5, 'AD'], [330, 'AA'], [100, 'AcDbPlotSettings'], [1, ''], [100, 'AcDbLayout'], [1, 'Sheet A'], [70, 1], [71, 1], [330, 'BEEF']]),
  ];
  const doc2 = { ...baseDoc(), dxfRaw: { entities: proxies, paper: [], blocks: {}, objects, classes: [], appIds: [] } };
  const dxf2 = IO.toDXF2000(doc2);
  assert.ok(!/\n\s*5\r?\nAD\r?\n/.test(dxf2) && !dxf2.includes('Sheet A'), 'stale foreign layouts are not written again');
  for (const t of ['MLINE', '3DFACE', 'WIPEOUT', 'TOLERANCE', 'MULTILEADER']) assert.ok(new RegExp('\\n\\s*0\\r?\\n' + t + '\\r?\\n').test(dxf2), t + ' written back');
  const bytes = await DWG.fromDXF(dxf2, 'AC1032');   // threw "viewport" errors before the fix
  assert.ok(bytes && bytes.length > 1000, 'DWG 2018 re-save works');
  const back = IO.fromDXF(await DWG.toDXF(bytes));
  assert.ok(back.entities.some((e) => e.type === 'line'), 'the re-saved DWG reopens with its line');
  assert.ok(back.raw.entities.some((r) => r.type === 'MLINE'), 'MLINE survives DWG save');
  console.log('dwg-layout-proxy: all tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
