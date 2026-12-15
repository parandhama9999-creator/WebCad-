// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Feature control frames (TOLERANCE) in drawings opened from DXF/DWG can be selected and edited.
   - TOLERANCE opens as a Cadora tolerance with its cells per row (empty cells kept), position, direction, height
   - it is drawn as boxed cells and can be picked on its frame
   - an unchanged one is saved back exactly as it was read; a changed one is saved as a TOLERANCE with its changes
   - a LEADER keeps the handle of the note / frame it points to
   Run with: node webcad/tests/tolerance-import.test.js */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

global.window = global;
for (const rel of ['geometry.js', 'mtext.js', 'entities.js', 'io.js', 'dxf2000.js', 'dxfproxy.js']) {
  const full = path.join(__dirname, '..', 'js', rel);
  vm.runInThisContext(fs.readFileSync(full, 'utf8'), { filename: full });
}

let pass = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); pass++; };
const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
const dxf = (rows) => rows.flat().map(String).join('\n') + '\n';
const rec = (type, ...codes) => [0, type, ...codes];

const tolRec = (handle, text, x, y) => rec('TOLERANCE', 5, handle, 100, 'AcDbEntity', 8, 'GDT', 100, 'AcDbFcf', 3, 'ISO',
  10, x, 20, y, 30, 0, 1, text, 11, 1, 21, 0, 31, 0);
const file = dxf([
  rec('SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1027'), rec('ENDSEC'),
  rec('SECTION', 2, 'TABLES'),
  rec('TABLE', 2, 'DIMSTYLE', 70, 1),
  rec('DIMSTYLE', 105, 'D1', 100, 'AcDbSymbolTableRecord', 100, 'AcDbDimStyleTableRecord', 2, 'ISO', 70, 0, 40, 2, 140, 1.5),
  rec('ENDTAB'), rec('ENDSEC'),
  rec('SECTION', 2, 'ENTITIES'),
  rec('LEADER', 5, 'L1', 100, 'AcDbEntity', 8, '0', 100, 'AcDbLeader', 3, 'ISO', 71, 1, 73, 1, 76, 2, 10, 0, 20, 0, 30, 0, 10, 20, 20, 30, 30, 0, 340, 'T1'),
  tolRec('T1', '%%vH13', 20, 30),
  tolRec('T2', '{\\Fgdt;j}%%v{\\Fgdt;n}0.05{\\Fgdt;m}%%vA%%vB^J{\\Fgdt;f}%%v0.02', 50, 50),
  rec('ENDSEC'), rec('EOF'),
]);

const m = IO.fromDXF(file);
const tols = m.entities.filter((e) => e.type === 'gdtol');
const t1 = tols.find((e) => e._dxfHandle === 'T1'), t2 = tols.find((e) => e._dxfHandle === 'T2');
const ld = m.entities.find((e) => e.type === 'leader');

/* ---- import ---- */
ok(tols.length === 2 && !(m.raw.entities || []).some((r) => r.type === 'TOLERANCE'), 'TOLERANCE records open as Cadora tolerances, not display-only records');
ok(t1 && t1.layer === 'GDT' && near(t1.x, 20) && near(t1.y, 30) && near(t1.rot, 0), 'it keeps its layer, position and direction');
ok(JSON.stringify(t1.rows) === JSON.stringify([['', 'H13']]), 'cells are kept in their places (empty symbol cell, then H13)');
ok(near(t1.h, 2 * 1.5 * 2), 'frame height is twice the dimension style text height (DIMTXT x DIMSCALE)');
ok(JSON.stringify(t2.rows) === JSON.stringify([['⌖', 'Ø0.05Ⓜ', 'A', 'B'], ['∥', '0.02']]), 'GD&T symbols, diameter and modifiers are read, two rows');
ok(ld && ld._annot === 'T1', 'a LEADER remembers the frame it points to');

/* ---- drawn and selectable ---- */
const pr = Ent.prims(t1);
ok(pr.some((q) => q.k === 'text' && q.s === 'H13') && !pr.some((q) => q.k === 'text' && /\|/.test(q.s)), 'H13 is drawn in a frame, without a "|" character');
ok(pr.filter((q) => q.k === 'seg').length === 4, 'one box for the one filled cell');
ok(Ent.hitDist(t1, { x: 20, y: 31 }, 0.3) < 0.3, 'it can be picked on its frame');
const pr2 = Ent.prims(t2);
ok(pr2.some((q) => q.k === 'circ') && pr2.some((q) => q.k === 'text' && q.s === 'A'), 'position symbol and datums are drawn');
const b2 = Ent.bbox(t2);
ok(b2 && b2.y1 < 50 - 3 * 1.5 * 2 / 2 * 2 + 1e-6, 'the second row sits below the first');

/* ---- move ---- */
const mv = Ent.transform(t1, G.mTranslate(5, 1));
ok(near(mv.x, 25) && near(mv.y, 31) && JSON.stringify(mv.rows) === JSON.stringify(t1.rows), 'moving keeps the contents');

/* ---- save ---- */
const docOf = (ents) => ({
  layers: m.layers, entities: ents.map((e, i) => ({ ...e, id: i + 1 })), blocks: m.blocks, nextId: 100, currentLayer: '0',
  layouts: [{ name: 'Layout1', ents: [] }], dxfRaw: m.raw, dimStyles: m.dimStyles,
  dxfMeta: { header: m.header, headerCodes: m.headerCodes, tableHandles: m.tableHandles, linetypes: m.linetypes },
});
const count = (t, type) => (t.match(new RegExp('\\n\\s*0\\r?\\n' + type + '\\r?\\n', 'g')) || []).length;
{
  const t = IO.toDXF2000(docOf(m.entities));
  ok(count(t, 'TOLERANCE') === 2 && t.includes('%%vH13') && t.includes('{\\Fgdt;j}%%v{\\Fgdt;n}0.05{\\Fgdt;m}%%vA%%vB^J{\\Fgdt;f}%%v0.02'), 'unchanged frames are written back exactly');
  const back = IO.fromDXF(t);
  ok(back.entities.filter((e) => e.type === 'gdtol').length === 2, 'and reopen as tolerances');
}
{
  const edited = m.entities.map((e) => (e === t1 ? { ...e, rows: [['', 'H14']] } : e));
  const t = IO.toDXF2000(docOf(edited));
  ok(count(t, 'TOLERANCE') === 2 && t.includes('%%vH14') && !t.includes('H13'), 'an edited frame is saved as a TOLERANCE with the new text, in the same cell');
  const back = IO.fromDXF(t);
  const b = back.entities.find((e) => e.type === 'gdtol' && e.rows[0][1] === 'H14');
  ok(b && near(b.x, 20) && near(b.h, t1.h) && !b._src === false, 'it reopens with the same place and size');
}
{
  const edited = m.entities.map((e) => (e === t1 ? { ...e, h: 10 } : e));
  const back = IO.fromDXF(IO.toDXF2000(docOf(edited)));
  ok(near(back.entities.find((e) => e.type === 'gdtol' && e.rows[0][1] === 'H13').h, 10), 'a changed frame height is kept (DIMTXT override)');
}
{
  const t = IO.toDXF2000(docOf([...m.entities, { ...t1 }]));
  ok(count(t, 'TOLERANCE') === 3, 'an exact copy is written as its own frame');
  const ls = t.split(/\r?\n/).map((x) => x.trim()), hs = [];
  for (let k = 0; k < ls.length - 1; k += 2) if (ls[k] === '5') hs.push(ls[k + 1]);
  ok(new Set(hs).size === hs.length, 'every handle in the saved file is unique');
}
/* ---- a tolerance set on one dimension survives a DXF / DWG save ---- */
{
  const d0 = { id: 1, type: 'dim', kind: 'linear', layer: '0', x1: 0, y1: 0, x2: 11.91, y2: 0, ox: 6, oy: 6, rot: 0, dec: 2, tolMode: 'limits', tolUpper: 1.25, tolLower: 0.25 };
  const txt = IO.toDXF2000({ layers: [{ name: '0', color: 7 }], entities: [d0], blocks: {}, nextId: 2, currentLayer: '0', layouts: [{ name: 'Layout1', ents: [] }] });
  ok(/1000\r?\nDSTYLE/.test(txt), 'written as AutoCAD DSTYLE overrides on the DIMENSION');
  const d1 = IO.fromDXF(txt).entities.find((e) => e.type === 'dim');
  ok(d1.tolMode === 'limits' && d1.tolUpper === 1.25 && d1.tolLower === 0.25, 'Cadora reopens it with the same tolerance');
  const L = txt.split(/\r?\n/), out = []; let skip = false;   // what AutoCAD keeps: without Cadora's own data
  for (let k = 0; k < L.length; k += 2) { const c = L[k].trim(), v = (L[k + 1] || '').trim(); if (c === '1001') skip = v === 'WEBCAD'; else if (+c < 1000) skip = false; if (!skip) out.push(L[k], L[k + 1]); }
  const b = IO.fromDXF(out.join('\n')), d2 = b.entities.find((e) => e.type === 'dim'), s = b.dimStyles[d2.dimstyle];
  ok(s && s.tolMode === 'limits' && s.tolUpper === 1.25 && s.tolLower === 0.25, 'from the AutoCAD overrides alone the tolerance comes back too');
}
/* AutoCAD tolerance codes: DIMLIM = limits (largest / smallest size), DIMTOL with different DIMTP / DIMTM = deviation, equal = symmetric */
for (const [mode, up, lo] of [['deviation', 1.25, 0.25], ['symmetric', 0.25, 0.25], ['limits', 1.25, 0.25]]) {
  const d0 = { id: 1, type: 'dim', kind: 'linear', layer: '0', x1: 0, y1: 0, x2: 11.91, y2: 0, ox: 6, oy: 6, rot: 0, dec: 2, tolMode: mode, tolUpper: up, tolLower: lo };
  const L = IO.toDXF2000({ layers: [{ name: '0', color: 7 }], entities: [d0], blocks: {}, nextId: 2, currentLayer: '0', layouts: [{ name: 'Layout1', ents: [] }] }).split(/\r?\n/), out = []; let skip = false;
  for (let k = 0; k < L.length; k += 2) { const c = L[k].trim(), v = (L[k + 1] || '').trim(); if (c === '1001') skip = v === 'WEBCAD'; else if (+c < 1000) skip = false; if (!skip) out.push(L[k], L[k + 1]); }
  const b = IO.fromDXF(out.join('\n')), d = b.entities.find((e) => e.type === 'dim'), s = b.dimStyles[d.dimstyle];
  ok(s && s.tolMode === mode, `${mode} is written with AutoCAD's codes and read back as ${mode}`);
}
{
  const lim = { type: 'dim', kind: 'linear', x1: 0, y1: 0, x2: 11.91, y2: 0, ox: 6, oy: 6, rot: 0, h: 2.5, dec: 2, tolMode: 'limits', tolUpper: 1.25, tolLower: 0.25 };
  ok(Ent.dimLabel(lim) === '13.16/11.66', 'limits label: 11.91 +1.25/-0.25 shows 13.16 / 11.66');
  ok(Ent.dimLabel({ ...lim, kind: 'dia', r: 11.91 / 2 }) === 'Ø13.16/11.66', 'a diameter keeps its Ø in front of the limits');
}
console.log(`tolerance-import: ${pass} checks passed`);
