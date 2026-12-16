// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Node tests for bidirectional associative dimensions (object <-> dimension). */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

global.window = global;
global.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
for (const rel of ['geometry.js', 'mtext.js', 'entities.js', 'commands.js', 'updates.js', 'cadora-ux.js']) {
  const full = path.join(__dirname, '..', 'js', rel);
  vm.runInThisContext(fs.readFileSync(full, 'utf8'), { filename: full });
}

const U = window.WebCADUpdates;

function runCmd(cmd, init, answers) {
  const ents = init.map((e) => ({ ...e }));
  const def = Commands.defs[cmd];
  const fn = Array.isArray(def) ? def[0] : def;
  const gen = fn({
    S: { dimStyle: 'Standard', dimHeight: 3.5 },
    preview: null,
    highlight: [],
    get: (id) => ents.find((e) => e.id === id) || null,
    visibleEntities: () => ents,
    add: (e) => { const ne = { id: ents.length + 1, ...e }; ents.push(ne); return ne.id; },
    replace: (id, e) => { const i = ents.findIndex((x) => x.id === id); if (i >= 0) ents[i] = { ...e, id }; },
    editable: () => true,
    log: () => {},
  });
  let step = gen.next();
  let k = 0;
  while (!step.done) {
    assert.ok(k < answers.length, `Unexpected extra prompt in ${cmd}: ${step.value && step.value.prompt}`);
    step = gen.next(answers[k++]);
  }
  return ents;
}

test('DIMLINEAR and DIMRADIUS attach assoc automatically', () => {
  const ents = runCmd('DIMLINEAR', [
    { id: 1, type: 'line', x1: 0, y1: 0, x2: 100, y2: 0 },
  ], [{ option: 'select' }, { id: 1, pt: { x: 50, y: 0 } }, { x: 50, y: 20 }]);
  const d = ents.find((e) => e.type === 'dim');
  assert.ok(d && d.assoc && d.assoc.p1 && d.assoc.p2, 'linear dim gets p1/p2 assoc');
  assert.equal(d.assoc.p1.id, 1);
  assert.equal(d.assoc.p2.id, 1);

  const cEnts = runCmd('DIMRADIUS', [
    { id: 1, type: 'circle', cx: 10, cy: 20, r: 25 },
  ], [{ id: 1, pt: { x: 35, y: 20 } }, { x: 45, y: 20 }]);
  const rd = cEnts.find((e) => e.type === 'dim');
  assert.ok(rd && rd.assoc && rd.assoc.obj, 'radial dim gets obj assoc');
  assert.equal(rd.assoc.obj.id, 1);

  const aEnts = runCmd('DIMARC', [
    { id: 1, type: 'arc', cx: 0, cy: 0, r: 30, a1: 0, a2: Math.PI / 2 },
  ], [{ id: 1, pt: { x: 30, y: 0 } }, { x: 35, y: 35 }]);
  const ad = aEnts.find((e) => e.type === 'dim');
  assert.ok(ad && ad.assoc && ad.assoc.obj, 'arc length dim gets obj assoc');
  assert.equal(ad.assoc.obj.id, 1);
});

test('syncDimAssoc follows moved/resized circle and detaches on dim-only move', () => {
  const list = [
    { id: 1, type: 'circle', cx: 0, cy: 0, r: 20 },
    { id: 2, type: 'dim', kind: 'rad', x1: 0, y1: 0, r: 20, ox: 30, oy: 0, assoc: { obj: { id: 1, at: { cx: 0, cy: 0, r: 20 } } } },
  ];
  list[0] = { id: 1, type: 'circle', cx: 10, cy: 5, r: 40 };
  const moved = U.syncDimAssoc(list);
  assert.deepEqual(moved, [2]);
  assert.equal(list[1].x1, 10);
  assert.equal(list[1].y1, 5);
  assert.equal(list[1].r, 40);
  assert.ok(Math.abs(list[1].ox - 70) < 1e-6 && Math.abs(list[1].oy - 5) < 1e-6);

  // Move dim alone (circle unchanged) -> detach assoc
  list[1] = { ...list[1], x1: 99, ox: 129 };
  U.syncDimAssoc(list);
  assert.equal(list[1].assoc, undefined);
});

test('parseDimNumericValue accepts pure numeric dim edits and preserves text overrides', () => {
  assert.equal(U.parseDimNumericValue({ type: 'dim' }, '120'), 120);
  assert.equal(U.parseDimNumericValue({ type: 'dim', kind: 'rad' }, 'R75.5'), 75.5);
  assert.equal(U.parseDimNumericValue({ type: 'dim', kind: 'dia' }, 'Ø150'), 150);
  assert.equal(U.parseDimNumericValue({ type: 'dim', kind: 'dia' }, '%%c80'), 80);
  assert.equal(U.parseDimNumericValue({ type: 'dim' }, '100 TYP'), null);
  assert.equal(U.parseDimNumericValue({ type: 'dim' }, '<> mm'), null);
  assert.equal(U.parseDimNumericValue({ type: 'dim' }, '<>'), null);
  assert.equal(U.parseDimNumericValue({ type: 'dim' }, '-5'), null);
});

test('driveDimChange resizes line (p1 anchored) and cascades sibling dims', () => {
  const list = [
    { id: 1, type: 'line', x1: 10, y1: 20, x2: 60, y2: 20 },
    { id: 2, type: 'dim', x1: 10, y1: 20, x2: 60, y2: 20, ox: 35, oy: 40, rot: 0, assoc: { p1: { id: 1, i: 0, at: { x: 10, y: 20 } }, p2: { id: 1, i: 1, at: { x: 60, y: 20 } } } },
    { id: 3, type: 'dim', x1: 10, y1: 20, x2: 60, y2: 20, ox: 35, oy: 0, rot: 0, assoc: { p1: { id: 1, i: 0, at: { x: 10, y: 20 } }, p2: { id: 1, i: 1, at: { x: 60, y: 20 } } } },
  ];
  const d = { ...list[1] };
  assert.equal(U.driveDimChange(list, d, 120), true);
  assert.equal(list[0].x1, 10);
  assert.equal(list[0].y1, 20);
  assert.equal(list[0].x2, 130);
  assert.equal(d.x2, 130);
  assert.equal(Ent.dimValue(list[2]), 120);
  assert.ok(list[1].assoc && list[1].assoc.p2, 'driving edit retains assoc');
});

test('driveDimChange keeps closed rectangle orthogonal when opposite edge moves', () => {
  const rect = {
    id: 1, type: 'pline', closed: true,
    pts: [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 30 }, { x: 0, y: 30 }],
  };
  const dim = {
    id: 2, type: 'dim', x1: 0, y1: 0, x2: 50, y2: 0, ox: 25, oy: -10, rot: 0,
    assoc: U.assocForEnds([rect], 1, { x: 0, y: 0 }, { x: 50, y: 0 }),
  };
  const list = [rect, dim];
  const d = { ...dim };
  assert.equal(U.driveDimChange(list, d, 80), true);
  assert.deepEqual(list[0].pts, [{ x: 0, y: 0 }, { x: 80, y: 0 }, { x: 80, y: 30 }, { x: 0, y: 30 }]);
});

test('driveDimChange resizes circle/arc from center and cascades to sibling radial/dia dims', () => {
  const list = [
    { id: 1, type: 'circle', cx: 15, cy: 25, r: 20 },
    { id: 2, type: 'dim', kind: 'dia', x1: 15, y1: 25, r: 20, ox: 45, oy: 25, assoc: { obj: { id: 1, at: { cx: 15, cy: 25, r: 20 } } } },
    { id: 3, type: 'dim', kind: 'rad', x1: 15, y1: 25, r: 20, ox: 15, oy: 55, assoc: { obj: { id: 1, at: { cx: 15, cy: 25, r: 20 } } } },
  ];
  const d = { ...list[1] };
  assert.equal(U.driveDimChange(list, d, 100), true);
  assert.equal(list[0].cx, 15);
  assert.equal(list[0].cy, 25);
  assert.equal(list[0].r, 50);
  assert.equal(list[2].r, 50);
  assert.equal(Ent.dimValue(list[2]), 50);
});

test('CadoraUX SolidWorks-style instant dims compute, parse, and resize line/circle/arc/rect cleanly', () => {
  const UX = window.CadoraUX;
  const st = { w2s: (p) => ({ x: 400 + p.x * 2, y: 300 - p.y * 2 }), MAP: { s: 2 } };

  // Line -> len & ang callouts and resizes
  const line = { id: 10, type: 'line', x1: 0, y1: 0, x2: 50, y2: 0 };
  const lBoxes = UX.computeInstantDims(line, st, false);
  assert.equal(lBoxes.length, 2);
  assert.equal(lBoxes[0].kind, 'len');
  assert.equal(lBoxes[1].kind, 'ang');
  assert.equal(UX.parseInstantDimInput(lBoxes[0], 'L 120'), 120);
  assert.equal(UX.parseInstantDimInput(lBoxes[1], '45°'), 45);
  const lLenUpd = UX.resizedEntityForInstantDim(line, lBoxes[0], 120);
  assert.equal(lLenUpd.x1, 0);
  assert.equal(lLenUpd.x2, 120);
  const lAngUpd = UX.resizedEntityForInstantDim(lLenUpd, lBoxes[1], 90);
  assert.ok(Math.abs(lAngUpd.x2) < 1e-6 && Math.abs(lAngUpd.y2 - 120) < 1e-6);

  // Circle & Arc -> rad & dia callouts and resizes
  const circ = { id: 11, type: 'circle', cx: 10, cy: 20, r: 25 };
  const cBoxes = UX.computeInstantDims(circ, st, false);
  const diaBox = cBoxes.find((b) => b.kind === 'dia');
  const radBox = cBoxes.find((b) => b.kind === 'rad');
  assert.ok(diaBox && radBox);
  assert.equal(UX.parseInstantDimInput(diaBox, 'Ø90'), 90);
  assert.equal(UX.resizedEntityForInstantDim(circ, diaBox, 90).r, 45);
  assert.equal(UX.resizedEntityForInstantDim(circ, radBox, 30).r, 30);

  // Rectangle -> width & height callouts and orthogonal resize
  const rect = {
    id: 12, type: 'pline', closed: true,
    pts: [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 20 }, { x: 0, y: 20 }],
  };
  const rBoxes = UX.computeInstantDims(rect, st, false);
  const wBox = rBoxes.find((b) => b.kind === 'rectW');
  const hBox = rBoxes.find((b) => b.kind === 'rectH');
  assert.ok(wBox && hBox);
  const rectW = UX.resizedEntityForInstantDim(rect, wBox, 75);
  assert.deepEqual(rectW.pts, [{ x: 0, y: 0 }, { x: 75, y: 0 }, { x: 75, y: 20 }, { x: 0, y: 20 }]);
  const rectWH = UX.resizedEntityForInstantDim(rectW, hBox, 50);
  assert.deepEqual(rectWH.pts, [{ x: 0, y: 0 }, { x: 75, y: 0 }, { x: 75, y: 50 }, { x: 0, y: 50 }]);

  // Disassociated dim (_disassoc) never falls back to resizing geometry
  const dl = [
    { id: 1, type: 'circle', cx: 0, cy: 0, r: 20 },
    { id: 2, type: 'dim', kind: 'rad', x1: 0, y1: 0, r: 20, ox: 30, oy: 0, _disassoc: true },
  ];
  const dd = { ...dl[1] };
  U.driveDimChange(dl, dd, 45);
  assert.equal(dl[0].r, 20);
  assert.equal(dd.r, 45);
});
