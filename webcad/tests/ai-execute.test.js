// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
/* WebCAD — Text-to-Drawing execute regression tests.
 * The Text to Drawing "Accept" path runs the validated spec through the real app context
 * (recordChange / api / WebCADAutomation / WebCADAIExecute). The app object must resolve to
 * the WebCAD context, not to the bare window. Run: node webcad/tests/ai-execute.test.js */
'use strict';

const assert = require('assert');
const E = require('../js/ai-execute.js'); /* module.exports = the WebCADAIExecute api object itself */
const D = require('../js/t2d-dsl.js');
const aiExecute = E;

global.window = global;

const SLOT_ENTITY = { type: 'pline', layer: 'OUTLINE', closed: true, pts: [{ x: -40, y: -10 }, { x: 40, y: -10 }, { x: 40, y: 10 }, { x: -40, y: 10 }], bulges: [0, 1, 0, 1] };
const SLOT_SPEC = {
  units: 'mm',
  layers: [{ name: 'AI', color: 7 }],
  entities: [SLOT_ENTITY],
  dimensions: [],
  expected: [],
};

function setup() {
  const ents = [];
  let nextId = 1;
  const layers = [{ name: 'OUTLINE', color: 7 }];
  const api = {
    add: (e) => { const ent = Object.assign({ id: 'e' + (nextId++) }, e); ents.push(ent); return ent.id; },
    allEntities: () => ents.map((e) => Object.assign({}, e)),
    allLayers: () => layers,
    layer: (n, c) => { const L = layers.find((l) => l.name === n); if (L) L.color = c; return n; },
    S: { dimStyle: 'Standard' },
  };
  const cad = {
    layer: (n, c) => { const L = layers.find((l) => l.name === n); if (L) L.color = c; return n; },
    add: (e) => api.add(e),
    pline: (pts, closed) => { const e = { type: 'pline', layer: layers[0] ? layers[0].name : '0', closed, pts }; ents.push(e); return 'e' + (nextId++); },
  };
  let changes = 0;
  const fakeWebCAD = {
    api,
    recordChange: (fn) => { changes++; fn(); },
    Kernel: null,
    WebCADAutomation: { makeCad: () => ({ cad, out: [] }) },
  };
  global.WebCAD = fakeWebCAD;
  global.WebCADAIExecute = aiExecute;
  return { ents, api, cad, changes: () => changes };
}

(async () => {
  /* 1. executeEntities through the app context: one undo group, one added closed pline. */
  {
    const ctx = setup();
    const ex = E.executeEntities(ctx.cad, [SLOT_ENTITY], [{ name: 'OUTLINE', color: 7 }], []);
    assert.strictEqual(ctx.changes(), 1, 'executeEntities must use the app recordChange (single undo step)');
    assert.strictEqual(ex.added.length, 1, 'one entity must be added');
    const e = ex.added[0];
    assert.strictEqual(e.type, 'pline');
    assert.strictEqual(e.closed, true, 'added pline must be closed');
    assert.strictEqual(e.pts.length, 4, 'slot pline keeps 4 vertices');
    assert.deepStrictEqual(e.bulges, [0, 1, 0, 1], 'slot semicircles must use bulge 1');
  }

  /* 2. executeDrawing resolves the app context and inserts the slot correctly. */
  {
    const ctx = setup();
    const res = await E.executeDrawing(SLOT_SPEC);
    assert.strictEqual(res.added.length, 1, 'executeDrawing must return the added entity');
    const e = res.added[0];
    assert.strictEqual(e.type, 'pline');
    assert.strictEqual(e.closed, true);
    assert.strictEqual(e.pts.length, 4);
    assert.deepStrictEqual(e.bulges, [0, 1, 0, 1]);
  }

  /* 3. The Text-to-Drawing Accept route: the local fast path -> DSL build -> execute. */
  {
    const ctx = setup();
    const built = D.build('P slot l=100 w=20 at=0,0');
    assert.ok(built.ok, built.errors && built.errors.join('; '));
    const res = await D.execute(built.spec, { layerName: 'AI' });
    assert.ok(res.added.length >= 1, 'the accept route must add the built slot');
    const e = res.added.find((x) => x.type === 'pline');
    assert.ok(e, 'an added pline must exist');
    assert.strictEqual(e.closed, true);
    assert.strictEqual(e.pts.length, 4);
    assert.deepStrictEqual(e.bulges, [0, 1, 0, 1]);
  }

  /* 4. An OPEN pline whose last point repeats the start closes, drops the duplicate
        vertex, and keeps one bulge per remaining segment. */
  {
    const ctx = setup();
    const repeated = { type: 'pline', layer: 'OUTLINE', closed: false,
      pts: [{ x: -40, y: -10 }, { x: 40, y: -10 }, { x: 40, y: 10 }, { x: -40, y: 10 }, { x: -40, y: -10 }],
      bulges: [0, 1, 0, 1, 0] };
    const ex = E.executeEntities(ctx.cad, [repeated], [{ name: 'OUTLINE', color: 7 }], []);
    assert.strictEqual(ex.added.length, 1, 'one pline must be added');
    const e = ex.added[0];
    assert.strictEqual(e.closed, true, 'a repeated start vertex must be converted to closed=true');
    assert.strictEqual(e.pts.length, 4, 'the duplicate closing vertex must be dropped');
    assert.deepStrictEqual(e.bulges, [0, 1, 0, 1], 'bulges must stay aligned with the remaining segments');
  }

  console.log('ai-execute: all assertions passed');
})().catch((e) => {
  console.error(e && e.stack || e);
  process.exit(1);
});
