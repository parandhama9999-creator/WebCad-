// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
/* Updates (v1.2.34) checks: new entity types, commands, data/standards helpers.
 * Loads geometry/entities/io/updates under Node with browser stubs.
 * Run: node webcad/tests/updates.test.js */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

global.window = global;
try { global.navigator = { userAgent: 'node' }; } catch (e) { /* getter-only in newer Node */ }
global.document = { createElement: () => ({ getContext: () => ({ measureText: () => ({ width: 10 }), font: '' }) }) };
global.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
global.sessionStorage = global.localStorage;
global.Commands = { defs: {}, aliases: {}, selectObjects: function* () { return []; } };

const jsDir = path.join(__dirname, '..', 'js');
for (const f of ['geometry.js', 'entities.js', 'io.js', 'updates.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(jsDir, f), 'utf8'), { filename: f });
}

let pass = 0, fail = 0;
const failedNames = [];
function ok(name, cond) {
  if (cond) pass++;
  else { fail++; failedNames.push(name); console.log(`FAIL ${name}`); }
}

/* Entities: poly3d / trace2d / solid2d / mline */
{
  const e3 = { type: 'poly3d', pts: [{ x: 0, y: 0, z: 0 }, { x: 10, y: 0, z: 5 }, { x: 10, y: 10, z: 5 }], closed: false };
  const pr = Ent.prims(e3);
  ok('poly3d prims are segments', pr.length === 2 && pr.every((p) => p.k === 'seg'));
  const bb = Ent.bbox(e3);
  ok('poly3d bbox', bb.x1 === 0 && bb.x2 === 10 && bb.y2 === 10);
  const len = Ent.length(e3);
  ok('poly3d length includes Z', Math.abs(len - (Math.hypot(10, 0, 5) + 10)) < 1e-9);

  const q = { type: 'solid2d', pts: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 5 }, { x: 0, y: 5 }] };
  ok('solid2d prims non-empty (outline + tris)', Ent.prims(q).length >= 4);
  const tr = { type: 'trace2d', pts: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 5 }, { x: 0, y: 5 }] };
  ok('trace2d prims are tris', Ent.prims(tr).length === 2 && Ent.prims(tr).every((p) => p.k === 'tri'));

  const ml = { type: 'mline', pts: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }], scale: 20, style: 'STANDARD' };
  const mp = Ent.prims(ml);
  ok('mline prims (2 edges)', mp.length >= 4 && mp.every((p) => p.k === 'seg'));
  ok('mline length > 0', Ent.length(ml) > 0);

  // transform keeps z for poly3d
  const t3 = Ent.transform(e3, G.mTranslate(5, 5));
  ok('poly3d transform keeps z', t3.pts[1].z === 5 && t3.pts[1].x === 15);

  // explode
  const ex = Ent.explode(q);
  ok('solid2d explodes to hatch', Array.isArray(ex) && ex[0] && ex[0].type === 'hatch');
  const ex3 = Ent.explode(e3);
  ok('poly3d explodes to pline', Array.isArray(ex3) && ex3[0].type === 'pline');
}

/* DXF round-trip: TRACE/SOLID stay editable objects (not hatch) */
{
  const dxf = [
    '0', 'SECTION', '2', 'ENTITIES',
    '0', 'TRACE', '8', '0', '10', '0', '20', '0', '11', '10', '21', '0', '13', '10', '23', '5', '12', '0', '22', '5',
    '0', 'SOLID', '8', '0', '10', '20', '20', '20', '11', '30', '21', '20', '13', '30', '23', '25', '12', '20', '22', '25',
    '0', 'ENDSEC', '0', 'EOF',
  ].join('\r\n') + '\r\n';
  const doc = IO.fromDXF(dxf);
  ok('DXF TRACE -> trace2d', doc.entities.some((e) => e.type === 'trace2d'));
  ok('DXF SOLID -> solid2d', doc.entities.some((e) => e.type === 'solid2d'));
}

/* Commands registered */
{
  for (const c of ['POLY3D', 'SOLID', 'TRACE2D', 'SETBYLAYER', 'MLEDIT', 'SCALE3D', 'DATAEXTRACTION', 'ATTEXT', 'ATTOUT', 'BREAKLINE', 'FLATTEN', 'LAYERTRANSLATOR', 'STDCHECK', 'SYSVDLG', 'PDFUNDERLAY', 'OBJOUT', 'BPARAMETER2']) {
    ok(`command ${c} registered`, !!Commands.defs[c]);
  }
  ok('alias 3DP -> POLY3D', Commands.aliases['3DP'] === 'POLY3D');
  ok('updates helper exported', typeof window.WebCADUpdates.scaleEntityZ === 'function');
  const scaled = window.WebCADUpdates.scaleEntityZ({ type: 'poly3d', pts: [{ x: 1, y: 2, z: 4 }] }, 2);
  ok('scaleEntityZ scales poly3d z', scaled.pts[0].z === 8);
}

/* Dynamic block extensions evaluate without throwing */
{
  Ent.setBlockSource(() => ({}));
  const def = {
    ents: [{ type: 'line', x1: 0, y1: 0, x2: 10, y2: 0 }],
    dyn: { params: [
      { type: 'polar', name: 'P1', base: { x: 0, y: 0 }, end: { x: 10, y: 0 } },
      { type: 'xy', name: 'XY1', base: { x: 0, y: 0 }, end: { x: 10, y: 0 } },
      { type: 'scaleAction', name: 'S1', a: { x: 0, y: 0 } },
      { type: 'arrayAction', name: 'A1', a: { x: 0, y: 0 }, count: 3 },
      { type: 'lookup', name: 'L1', values: ['A', 'B'], def: 'A', sel: [0] },
    ] },
  };
  let threw = null;
  try {
    const out = Ent.dynEnts(def, { P1: 20, S1: 2, A1: 2, L1: 'B' });
    ok('dynEnts extended types produce geometry', Array.isArray(out) && out.length >= 1);
  } catch (e) { threw = e; }
  ok('dynEnts extended types do not throw', !threw);
}

/* LISP shims present */
{
  const lispSrc = fs.readFileSync(path.join(jsDir, 'lisp.js'), 'utf8');
  ok('VL-STRING-TRIM defined', /VL-STRING-TRIM/.test(lispSrc));
  ok('VL-REGEXP-TEST defined', /VL-REGEXP-TEST/.test(lispSrc));
  ok('VLAX-INVOKE-METHOD defined', /VLAX-INVOKE-METHOD/.test(lispSrc));
}

console.log(`\nupdates: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
